import "server-only";

import { catalog, describeCatalog, type Op, type OpErrorCode, toOpError } from "@aiku/core";

import { type ContentKind, contentKindsOfTables } from "@/lib/cache/content-paths";
import { sha256Hex } from "@/lib/oauth/codes";
import { acceptedResource } from "@/lib/oauth/resource";
import type { TokenActor } from "@/lib/oauth/store";

import type { StepsAnswer } from "./steps";
import { checkUploaded, signPlannedUploads, type UploadBucket } from "./uploads";

/**
 * aiku.kr's gateway for operations (GET /api/ops, POST /api/ops/{name}), apart
 * from the database so that it can be tested. Every call carries an access
 * token from aiku.kr's OAuth server; the operation runs as aiku_agent with the
 * token's member as the actor, and the database decides what that member may do.
 */

/** One of the operations of a change. */
export type OpStep = { op: Op; args: Record<string, unknown> };

export type GatewayDeps = {
  /** The member behind an access token's hash, with the resource it was issued for. */
  tokenActor(accessHash: string): Promise<TokenActor | null>;
  /** ops.actor_allowed: capability → whether the actor holds it now. */
  allowed(actorId: string, capabilities: readonly string[]): Promise<Record<string, boolean>>;
  /** ops.<rpc>(actor, args). Throws an OpError when refused. */
  run(actorId: string, op: Op, args: Record<string, unknown>): Promise<unknown>;
  /** ops.run_steps: several as one change, held back while it warns of something not accepted. */
  runSteps(
    actorId: string,
    steps: readonly OpStep[],
    accepted: readonly string[],
  ): Promise<StepsAnswer>;
  /** What the actor's header shows besides name and generation: grade and current titles. */
  profile(actorId: string): Promise<ActorProfile>;
};

/** What running an operation needs besides GatewayDeps. */
export type RunDeps = GatewayDeps & {
  /** Rebuilds the public pages that show these kinds of content (revalidateContent). */
  revalidate(kinds: readonly ContentKind[]): void;
  /** The uploads bucket, for operations that take files. */
  bucket: UploadBucket;
};

/** A member's grade (key and label, e.g. senior, 시니어) and titles in the generation in office. */
export type ActorProfile = { grade: string; gradeLabel: string; positions: string[] };

export type GatewayContext = { origin: string; mcpResource?: string };

export type GatewayErrorCode = OpErrorCode | "UNAUTHENTICATED";

const STATUS: Record<GatewayErrorCode, number> = {
  OPS_FORBIDDEN: 403,
  OPS_NOT_FOUND: 404,
  OPS_AMBIGUOUS: 409,
  OPS_INVALID_ARGS: 400,
  OPS_UNAVAILABLE: 503,
  UNAUTHENTICATED: 401,
};

const NO_STORE = { "Cache-Control": "no-store" };

const errorResponse = (code: GatewayErrorCode, detail: string, headers: HeadersInit = {}) =>
  Response.json(
    { error: { code, detail } },
    { status: STATUS[code], headers: { ...NO_STORE, ...headers } },
  );

/** The token in `Authorization: Bearer …`, or null. */
export function bearerToken(request: Request): string | null {
  const match = /^Bearer\s+(\S+)\s*$/i.exec(request.headers.get("authorization") ?? "");
  return match?.[1] ?? null;
}

/** The actor of the request's token, or the 401 to answer with. */
async function authenticate(
  request: Request,
  context: GatewayContext,
  deps: GatewayDeps,
): Promise<{ actor: TokenActor } | { response: Response }> {
  const token = bearerToken(request);
  const actor = token ? await deps.tokenActor(sha256Hex(token)) : null;
  // A token for another resource than this gateway or the MCP server is not taken here.
  const forHere =
    actor &&
    (actor.resource === null ||
      acceptedResource(actor.resource, context.origin, context.mcpResource) !== null);
  if (actor && forHere) return { actor };
  return {
    response: errorResponse(
      "UNAUTHENTICATED",
      token
        ? "로그인이 만료되었거나 취소되었습니다. aiku login으로 다시 로그인하세요."
        : "로그인이 필요합니다. aiku login으로 로그인하세요.",
      {
        "WWW-Authenticate": token
          ? 'Bearer realm="aiku", error="invalid_token"'
          : 'Bearer realm="aiku"',
      },
    ),
  };
}

// The catalog does not change while the server runs.
const described = describeCatalog(catalog);
const capabilities = [...new Set(catalog.map((op) => op.capability))];

/** Whether an If-None-Match header names this ETag (weak comparison, RFC 9110 §13.1.2). */
function matches(ifNoneMatch: string | null, etag: string): boolean {
  if (!ifNoneMatch) return false;
  if (ifNoneMatch.trim() === "*") return true;
  const bare = (tag: string) => tag.trim().replace(/^W\//, "");
  return ifNoneMatch.split(",").some((tag) => bare(tag) === bare(etag));
}

/**
 * GET /api/ops: the actor and every operation with whether they may run it now.
 * The ETag covers the whole answer for this member, so a change of level or of
 * the catalog changes it; the token is checked before a 304.
 */
export async function catalogResponse(
  request: Request,
  context: GatewayContext,
  deps: GatewayDeps,
): Promise<Response> {
  const auth = await authenticate(request, context, deps);
  if ("response" in auth) return auth.response;
  const { actor } = auth;
  try {
    const [allowed, profile] = await Promise.all([
      deps.allowed(actor.id, capabilities),
      deps.profile(actor.id),
    ]);
    const body = JSON.stringify({
      actor: {
        id: actor.id,
        name: actor.name,
        generation: actor.generation,
        level: actor.level,
        ...profile,
      },
      operations: described.map(({ examples, input, ...op }) => ({
        ...op,
        allowed: allowed[op.capability] === true,
        examples,
        input,
      })),
    });
    const etag = `"${sha256Hex(body).slice(0, 32)}"`;
    const headers = {
      ETag: etag,
      "Cache-Control": "private, no-cache",
      Vary: "Authorization",
    };
    if (matches(request.headers.get("if-none-match"), etag)) {
      return new Response(null, { status: 304, headers });
    }
    return new Response(body, {
      status: 200,
      headers: { ...headers, "Content-Type": "application/json" },
    });
  } catch (error) {
    return failure(error);
  }
}

/** POST /api/ops/{name}: runs one operation with the JSON body as its arguments. */
export async function runResponse(
  request: Request,
  name: string,
  context: GatewayContext,
  deps: RunDeps,
): Promise<Response> {
  const auth = await authenticate(request, context, deps);
  if ("response" in auth) return auth.response;
  const op = catalog.find((entry) => entry.name === name);
  if (!op) {
    return errorResponse(
      "OPS_NOT_FOUND",
      `존재하지 않는 작업입니다: ${name.slice(0, 80)}. GET /api/ops에서 작업 목록을 볼 수 있습니다.`,
    );
  }
  const text = await request.text().catch(() => "");
  let args: unknown = {};
  try {
    if (text.trim()) args = JSON.parse(text);
  } catch {
    args = null;
  }
  if (typeof args !== "object" || args === null || Array.isArray(args)) {
    return errorResponse("OPS_INVALID_ARGS", "인자는 JSON 객체로 보내 주세요.");
  }
  try {
    const result = await executeOperation(auth.actor.id, op, args as Record<string, unknown>, deps);
    return Response.json({ result }, { headers: NO_STORE });
  } catch (error) {
    return failure(error);
  }
}

/**
 * One operation for one member, the way every client's goes (the aiku command,
 * the MCP server and the site's own editors): files go straight to the bucket,
 * so a real run needs them there first and a dry run answers with where to send
 * each; a kept write rebuilds the public pages it shows on.
 */
export async function executeOperation(
  actorId: string,
  op: Op,
  args: Record<string, unknown>,
  deps: Pick<RunDeps, "run" | "bucket" | "revalidate">,
): Promise<unknown> {
  await checkUploaded(op, args, deps.bucket);
  const result = await signPlannedUploads(op, await deps.run(actorId, op, args), deps.bucket);
  if (op.risk !== "read") rebuildPages(result, deps);
  return result;
}

/**
 * Several operations for one member as one change, which is how the site's editors save:
 * all of them are kept or none, and the public pages are rebuilt once it is kept.
 */
export async function executeSteps(
  actorId: string,
  steps: readonly OpStep[],
  accepted: readonly string[],
  deps: Pick<RunDeps, "runSteps" | "bucket" | "revalidate">,
): Promise<StepsAnswer> {
  await Promise.all(steps.map(({ op, args }) => checkUploaded(op, args, deps.bucket)));
  const answer = await deps.runSteps(actorId, steps, accepted);
  for (const result of answer.results) rebuildPages(result, deps);
  return answer;
}

/**
 * After a write that was kept (not a dry run), the public pages showing the
 * tables it changed are rebuilt at once rather than within the hour. The write
 * is already saved, so a failure here is logged and does not fail the answer.
 */
function rebuildPages(result: unknown, deps: Pick<RunDeps, "revalidate">): void {
  if (typeof result !== "object" || result === null) return;
  const { dry_run: dryRun, tables } = result as { dry_run?: unknown; tables?: unknown };
  if (dryRun !== false || !Array.isArray(tables)) return;
  const kinds = contentKindsOfTables(
    tables.filter((table): table is string => typeof table === "string"),
  );
  if (kinds.length === 0) return;
  try {
    deps.revalidate(kinds);
  } catch (error) {
    console.error("[ops gateway] revalidate", error);
  }
}

/**
 * A refusal keeps the database's code and Korean detail. Anything else is
 * logged and answered without its text, which can hold connection details.
 */
function failure(error: unknown): Response {
  const opError = toOpError(error);
  if (opError.code === "OPS_UNAVAILABLE") {
    console.error("[ops gateway]", opError.cause ?? error);
    return errorResponse(
      "OPS_UNAVAILABLE",
      "현재 작업을 실행할 수 없습니다. 잠시 후 다시 시도해 주세요.",
    );
  }
  return errorResponse(opError.code, opError.message);
}
