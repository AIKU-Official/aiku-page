import { catalog, OpError } from "@aiku/core";
import { describe, expect, it, vi } from "vitest";

import { contentKindsOfTables } from "@/lib/cache/content-paths";
import { sha256Hex } from "@/lib/oauth/codes";
import type { TokenActor } from "@/lib/oauth/store";

import { catalogResponse, executeSteps, runResponse, type RunDeps } from "./gateway";

// The gateway maps a write's tables to pages through content-paths, a server-only module.
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const CONTEXT = { origin: "https://aiku.kr" };
const ACTOR: TokenActor = {
  id: "00000000-0000-4000-8000-0000000000d1",
  name: "테스트회원",
  generation: "99기",
  level: "member",
  resource: null,
};

/** Deps where the token "good" belongs to ACTOR, who may read seasons only. */
function fakeDeps(overrides: Partial<RunDeps> = {}): RunDeps {
  return {
    tokenActor: vi.fn(async (hash: string) => (hash === sha256Hex("good") ? ACTOR : null)),
    allowed: vi.fn(async (_actor: string, capabilities: readonly string[]) =>
      Object.fromEntries(
        capabilities.map((capability) => [capability, capability === "seasons:read"]),
      ),
    ),
    run: vi.fn(async () => ({ name: "26-2" })),
    runSteps: vi.fn(async () => ({ results: [], warnings: [] })),
    profile: vi.fn(async () => ({ grade: "junior", gradeLabel: "주니어", positions: [] })),
    revalidate: vi.fn(),
    bucket: {
      signUpload: vi.fn(async (key: string) => `https://r2.example/${key}?signed`),
      stat: vi.fn(async () => null),
    },
    ...overrides,
  };
}

const get = (headers: Record<string, string> = {}) =>
  new Request("https://aiku.kr/api/ops", { headers });
const post = (name: string, body: string, token = "good") =>
  new Request(`https://aiku.kr/api/ops/${name}`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body,
  });

describe("GET /api/ops", () => {
  it("asks for a token, and says when the one sent is no good", async () => {
    const none = await catalogResponse(get(), CONTEXT, fakeDeps());
    expect(none.status).toBe(401);
    expect(none.headers.get("www-authenticate")).toBe('Bearer realm="aiku"');
    expect(await none.json()).toMatchObject({ error: { code: "UNAUTHENTICATED" } });

    const bad = await catalogResponse(get({ authorization: "Bearer stale" }), CONTEXT, fakeDeps());
    expect(bad.status).toBe(401);
    expect(bad.headers.get("www-authenticate")).toBe('Bearer realm="aiku", error="invalid_token"');
  });

  it("lists every operation with whether the actor may run it", async () => {
    const deps = fakeDeps();
    const response = await catalogResponse(get({ authorization: "Bearer good" }), CONTEXT, deps);
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.actor).toEqual({
      id: ACTOR.id,
      name: "테스트회원",
      generation: "99기",
      level: "member",
      grade: "junior",
      gradeLabel: "주니어",
      positions: [],
    });
    expect(body.operations).toHaveLength(catalog.length);
    const seasons = body.operations.find((op: { name: string }) => op.name === "seasons.resolve");
    expect(seasons).toMatchObject({
      toolName: "seasons_resolve",
      command: ["seasons", "resolve"],
      capability: "seasons:read",
      risk: "read",
      allowed: true,
      input: { type: "object" },
    });
    expect(
      body.operations.find((op: { name: string }) => op.name === "points.summary").allowed,
    ).toBe(false);
    // Each capability is asked once, of the database.
    expect(deps.allowed).toHaveBeenCalledTimes(1);
  });

  it("answers a matching If-None-Match with 304, but only for a good token", async () => {
    const first = await catalogResponse(get({ authorization: "Bearer good" }), CONTEXT, fakeDeps());
    const etag = first.headers.get("etag")!;
    expect(etag).toMatch(/^"[0-9a-f]{32}"$/);

    const again = await catalogResponse(
      get({ authorization: "Bearer good", "if-none-match": `W/${etag}` }),
      CONTEXT,
      fakeDeps(),
    );
    expect(again.status).toBe(304);

    const stranger = await catalogResponse(
      get({ authorization: "Bearer stale", "if-none-match": etag }),
      CONTEXT,
      fakeDeps(),
    );
    expect(stranger.status).toBe(401);

    // Another level, another body, another ETag.
    const promoted = fakeDeps({
      allowed: async (_a, caps) => Object.fromEntries(caps.map((c) => [c, true])),
    });
    const changed = await catalogResponse(
      get({ authorization: "Bearer good", "if-none-match": etag }),
      CONTEXT,
      promoted,
    );
    expect(changed.status).toBe(200);
    expect(changed.headers.get("etag")).not.toBe(etag);
  });

  it("takes tokens for the MCP server but not for another resource", async () => {
    const forMcp = fakeDeps({
      tokenActor: async () => ({ ...ACTOR, resource: "https://mcp.aiku.kr/mcp" }),
    });
    expect(
      (await catalogResponse(get({ authorization: "Bearer x" }), CONTEXT, forMcp)).status,
    ).toBe(200);
    const elsewhere = fakeDeps({
      tokenActor: async () => ({ ...ACTOR, resource: "https://evil.example" }),
    });
    expect(
      (await catalogResponse(get({ authorization: "Bearer x" }), CONTEXT, elsewhere)).status,
    ).toBe(401);
  });
});

describe("POST /api/ops/{name}", () => {
  it("runs the operation for the token's member", async () => {
    const deps = fakeDeps();
    const response = await runResponse(
      post("seasons.resolve", '{"season":"26-2"}'),
      "seasons.resolve",
      CONTEXT,
      deps,
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ result: { name: "26-2" } });
    expect(deps.run).toHaveBeenCalledWith(
      ACTOR.id,
      catalog.find((op) => op.name === "seasons.resolve"),
      { season: "26-2" },
    );
  });

  it("takes an empty body as no arguments", async () => {
    const deps = fakeDeps();
    expect(
      (await runResponse(post("recruitment.current", ""), "recruitment.current", CONTEXT, deps))
        .status,
    ).toBe(200);
    expect(deps.run).toHaveBeenCalledWith(ACTOR.id, expect.anything(), {});
  });

  it("answers each refusal with its code and status", async () => {
    const cases = [
      ["OPS_FORBIDDEN", 403],
      ["OPS_NOT_FOUND", 404],
      ["OPS_AMBIGUOUS", 409],
      ["OPS_INVALID_ARGS", 400],
    ] as const;
    for (const [code, status] of cases) {
      const deps = fakeDeps({ run: async () => Promise.reject(new OpError(code, "한국어 설명")) });
      const response = await runResponse(
        post("members.find", '{"query":"x"}'),
        "members.find",
        CONTEXT,
        deps,
      );
      expect(response.status, code).toBe(status);
      expect(await response.json()).toEqual({ error: { code, detail: "한국어 설명" } });
    }
  });

  it("hides the text of unexpected failures", async () => {
    const deps = fakeDeps({
      run: async () => Promise.reject(new Error("password authentication failed for aiku_agent")),
    });
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await runResponse(
      post("members.find", '{"query":"x"}'),
      "members.find",
      CONTEXT,
      deps,
    );
    spy.mockRestore();
    expect(response.status).toBe(503);
    const body = await response.json();
    expect(body.error.code).toBe("OPS_UNAVAILABLE");
    expect(body.error.detail).not.toContain("aiku_agent");
  });

  it("refuses unknown operations, bad JSON and missing tokens before running anything", async () => {
    const deps = fakeDeps();
    expect(
      (await runResponse(post("members.delete", "{}"), "members.delete", CONTEXT, deps)).status,
    ).toBe(404);
    expect(
      (await runResponse(post("members.find", "{oops"), "members.find", CONTEXT, deps)).status,
    ).toBe(400);
    expect(
      (await runResponse(post("members.find", "[1]"), "members.find", CONTEXT, deps)).status,
    ).toBe(400);
    expect(
      (await runResponse(post("members.find", "{}", "stale"), "members.find", CONTEXT, deps))
        .status,
    ).toBe(401);
    expect(deps.run).not.toHaveBeenCalled();
  });
});

describe("after a write", () => {
  const write = (name: string, result: unknown, overrides: Partial<RunDeps> = {}) => {
    const deps = fakeDeps({ run: vi.fn(async () => result), ...overrides });
    return { deps, response: runResponse(post(name, '{"batch":"x"}'), name, CONTEXT, deps) };
  };

  it("rebuilds the public pages that show the tables it changed", async () => {
    const { deps, response } = write("history.undo", {
      dry_run: false,
      batch: "b-1",
      tables: ["point_events", "project_members", "members"],
    });
    expect((await response).status).toBe(200);
    expect(deps.revalidate).toHaveBeenCalledExactlyOnceWith(["projects", "members"]);
  });

  it("rebuilds nothing for a dry run, a read, or tables no public page shows", async () => {
    const plan = { dry_run: true, tables: ["projects"] };
    const dry = write("history.undo", plan);
    expect(await (await dry.response).json()).toEqual({ result: plan });
    expect(dry.deps.revalidate).not.toHaveBeenCalled();

    const read = write("history.list", { dry_run: false, tables: ["projects"] });
    await read.response;
    expect(read.deps.revalidate).not.toHaveBeenCalled();

    const points = write("points.add", {
      dry_run: false,
      tables: ["point_event_members", "point_events"],
    });
    await points.response;
    expect(points.deps.revalidate).not.toHaveBeenCalled();
  });

  it("rebuilds the pages of every step of a change that was kept, and none of one held back", async () => {
    const op = catalog.find((entry) => entry.name === "members.update")!;
    const steps = [{ op, args: {} }];
    const kept = fakeDeps({
      runSteps: vi.fn(async () => ({
        results: [
          { dry_run: false, tables: ["members"] },
          { dry_run: false, tables: ["projects"] },
        ],
        warnings: [],
      })),
    });
    await executeSteps(ACTOR.id, steps, ["said"], kept);
    expect(kept.runSteps).toHaveBeenCalledWith(ACTOR.id, steps, ["said"]);
    expect(kept.revalidate).toHaveBeenCalledTimes(2);

    const held = fakeDeps({ runSteps: vi.fn(async () => ({ results: [], warnings: ["…"] })) });
    expect(await executeSteps(ACTOR.id, steps, [], held)).toMatchObject({ warnings: ["…"] });
    expect(held.revalidate).not.toHaveBeenCalled();
  });

  it("still answers with the saved write when the rebuild fails", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { response } = write(
      "history.undo",
      { dry_run: false, tables: ["news"] },
      {
        revalidate: () => {
          throw new Error("no cache");
        },
      },
    );
    expect((await response).status).toBe(200);
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });
});

describe("files", () => {
  const TALK = "00000000-0000-4000-8000-0000000000b1";
  const PATH = `talks/${TALK}/1797883251326-fa62ea638a4d4667-slides.pdf`;
  const planned = (name: string, bytes: number, path = PATH) => ({
    talk: { id: TALK },
    dry_run: true,
    tables: ["session_talk_files"],
    uploads: [{ arg: "files", index: 0, name, bytes, path }],
  });
  const call = (name: string, args: unknown, deps: RunDeps) =>
    runResponse(post(name, JSON.stringify(args)), name, CONTEXT, deps);

  it("answers a dry run with a signed upload for each file", async () => {
    const deps = fakeDeps({ run: vi.fn(async () => planned("발표 slides.pdf", 1234)) });
    const response = await call(
      "talks.files_add",
      { talk: TALK, files: [{ name: "발표 slides.pdf", bytes: 1234 }], dry_run: true },
      deps,
    );
    expect(response.status).toBe(200);
    expect((await response.json()).result.uploads).toEqual([
      {
        arg: "files",
        index: 0,
        name: "발표 slides.pdf",
        bytes: 1234,
        path: PATH,
        content_type: "application/pdf",
        url: `https://r2.example/${PATH}?signed`,
        expires_in: 600,
      },
    ]);
    expect(deps.bucket.signUpload).toHaveBeenCalledExactlyOnceWith(PATH, "application/pdf", 1234);
    expect(deps.bucket.stat).not.toHaveBeenCalled();
  });

  it("refuses a file too big for its kind before signing anything", async () => {
    const deps = fakeDeps({ run: vi.fn(async () => planned("big.pdf", 51 * 1024 * 1024)) });
    const response = await call(
      "talks.files_add",
      { talk: TALK, files: [{ name: "big.pdf", bytes: 51 * 1024 * 1024 }], dry_run: true },
      deps,
    );
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: {
        code: "OPS_INVALID_ARGS",
        detail: "big.pdf 파일 용량이 제한을 초과했습니다. (최대 50MB)",
      },
    });
    expect(deps.bucket.signUpload).not.toHaveBeenCalled();
  });

  it("checks pictures against the image limits", async () => {
    const path = `projects/${TALK}/1797883251326-fa62ea638a4d4667-photo.png`;
    const deps = fakeDeps({
      run: vi.fn(async () => ({
        dry_run: true,
        uploads: [
          { arg: "images_add", index: 0, name: "photo.png", bytes: 11 * 1024 * 1024, path },
        ],
      })),
    });
    const response = await call(
      "projects.files_set",
      {
        project: TALK,
        images_add: [{ name: "photo.png", bytes: 11 * 1024 * 1024 }],
        dry_run: true,
      },
      deps,
    );
    expect(response.status).toBe(400);
    expect((await response.json()).error.detail).toContain("최대 10MB");
  });

  it("does not hand out a URL for a key of another shape", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const deps = fakeDeps({
      run: vi.fn(async () => planned("slides.pdf", 10, "talks/../../secret.pdf")),
    });
    const response = await call("talks.files_add", { talk: TALK, dry_run: true }, deps);
    spy.mockRestore();
    expect(response.status).toBe(503);
    expect(deps.bucket.signUpload).not.toHaveBeenCalled();
  });

  it("keeps a real run only once every file is in the bucket with its size", async () => {
    const args = { talk: TALK, files: [{ name: "slides.pdf", bytes: 1234, path: PATH }] };
    const saved = { dry_run: false, tables: ["session_talk_files"] };

    const absent = fakeDeps({ run: vi.fn(async () => saved) });
    const refused = await call("talks.files_add", args, absent);
    expect(refused.status).toBe(400);
    expect(await refused.json()).toEqual({
      error: { code: "OPS_INVALID_ARGS", detail: "아직 업로드되지 않은 파일입니다: slides.pdf" },
    });
    expect(absent.bucket.stat).toHaveBeenCalledWith(PATH);
    expect(absent.run).not.toHaveBeenCalled();

    const partial = fakeDeps({
      run: vi.fn(async () => saved),
      bucket: { signUpload: vi.fn(), stat: vi.fn(async () => ({ bytes: 1000 })) },
    });
    expect((await call("talks.files_add", args, partial)).status).toBe(400);
    expect(partial.run).not.toHaveBeenCalled();

    const whole = fakeDeps({
      run: vi.fn(async () => saved),
      bucket: { signUpload: vi.fn(), stat: vi.fn(async () => ({ bytes: 1234 })) },
    });
    const kept = await call("talks.files_add", args, whole);
    expect(kept.status).toBe(200);
    expect(await kept.json()).toEqual({ result: saved });
    expect(whole.run).toHaveBeenCalledWith(ACTOR.id, expect.anything(), args);
  });

  it("checks a project's slides as one item, and leaves a cleared one alone", async () => {
    const path = `projects/${TALK}/1797883251326-fa62ea638a4d4667-deck.pdf`;
    const deps = fakeDeps({ run: vi.fn(async () => ({ dry_run: false, tables: ["projects"] })) });
    const response = await call(
      "projects.files_set",
      { project: TALK, presentation: { name: "deck.pdf", bytes: 5, path } },
      deps,
    );
    expect(response.status).toBe(400);
    expect(deps.bucket.stat).toHaveBeenCalledExactlyOnceWith(path);

    const clear = fakeDeps({ run: vi.fn(async () => ({ dry_run: false, tables: ["projects"] })) });
    expect(
      (await call("projects.files_set", { project: TALK, presentation: null }, clear)).status,
    ).toBe(200);
    expect(clear.bucket.stat).not.toHaveBeenCalled();
    expect(clear.revalidate).toHaveBeenCalledExactlyOnceWith(["projects"]);
  });

  it("lists which arguments carry files in the catalog", async () => {
    const response = await catalogResponse(
      get({ authorization: "Bearer good" }),
      CONTEXT,
      fakeDeps(),
    );
    const operations = (await response.json()).operations as { name: string; uploads?: unknown }[];
    expect(operations.find((op) => op.name === "talks.files_add")?.uploads).toEqual([
      { arg: "files", many: true, kind: "pdf" },
    ]);
    expect(operations.find((op) => op.name === "talks.list")).not.toHaveProperty("uploads");
  });
});

describe("contentKindsOfTables", () => {
  it("names each kind of content once, in its usual order", () => {
    expect(
      contentKindsOfTables([
        "recruitments",
        "aikuthon_awards",
        "aikuthon_tags",
        "tags",
        "project_tags",
        "member_profiles",
        "generations",
        "member_positions",
        "news",
      ]),
    ).toEqual(["news", "projects", "members", "aikuthons", "recruitments"]);
    expect(contentKindsOfTables(["aikuthons"])).toEqual(["aikuthons"]);
    expect(contentKindsOfTables(["aikuthon_applications"])).toEqual([]);
    expect(contentKindsOfTables(["recruitments"])).toEqual(["members", "recruitments"]);
    expect(contentKindsOfTables(["recruitment_officers"])).toEqual(["members"]);
    expect(contentKindsOfTables(["point_events", "attendance", "toString"])).toEqual([]);
  });
});
