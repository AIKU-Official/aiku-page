import { catalog, OpError } from "@aiku/core";
import { describe, expect, it, vi } from "vitest";

import { sha256Hex } from "@/lib/oauth/codes";
import type { TokenActor } from "@/lib/oauth/endpoints";

import { catalogResponse, type GatewayDeps, runResponse } from "./gateway";

const CONTEXT = { origin: "https://aiku.kr" };
const ACTOR: TokenActor = {
  id: "00000000-0000-4000-8000-0000000000d1",
  name: "테스트회원",
  generation: "99기",
  level: "member",
  resource: null,
};

/** Deps where the token "good" belongs to ACTOR, who may read seasons only. */
function fakeDeps(overrides: Partial<GatewayDeps> = {}): GatewayDeps {
  return {
    tokenActor: vi.fn(async (hash: string) => (hash === sha256Hex("good") ? ACTOR : null)),
    allowed: vi.fn(async (_actor: string, capabilities: readonly string[]) =>
      Object.fromEntries(
        capabilities.map((capability) => [capability, capability === "seasons:read"]),
      ),
    ),
    run: vi.fn(async () => ({ name: "26-2" })),
    profile: vi.fn(async () => ({ grade: "junior", gradeLabel: "주니어", positions: [] })),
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
