import { describe, expect, it, vi } from "vitest";

import { checkAuthorizeRequest } from "./authorize";
import { normalizeUserCode, newUserCode, s256Challenge, sha256Hex } from "./codes";
import {
  authorizationServerMetadata,
  DEVICE_GRANT,
  deviceAuthorization,
  registerClient,
  revokeToken,
  tokenGrant,
} from "./endpoints";
import { redirectAllowed, redirectUriProblem } from "./redirect";
import { acceptedResource } from "./resource";
import { type OAuthClient, type OAuthStore, OAuthTakenError } from "./store";

const ORIGIN = "https://aiku.kr";
const CLI: OAuthClient = {
  id: "aiku-cli",
  name: "AIKU CLI",
  redirectUris: ["http://127.0.0.1/callback"],
  device: true,
};
const MCP: OAuthClient = {
  id: "mcp_x",
  name: "Claude",
  redirectUris: ["https://claude.ai/api/mcp/auth_callback"],
  device: false,
};

/** A store that answers what each test sets, and records what it was asked. */
function fakeStore(overrides: Partial<OAuthStore> = {}): OAuthStore {
  return {
    client: async (id) => [CLI, MCP].find((client) => client.id === id) ?? null,
    registerClient: vi.fn(async () => {}),
    createCode: vi.fn(async () => {}),
    exchangeCode: vi.fn(async () => ({ expiresIn: 3600 })),
    startDevice: vi.fn(async () => ({ expiresIn: 600, interval: 5 })),
    pollDevice: vi.fn(async () => ({ status: "pending" as const })),
    refresh: vi.fn(async () => ({ expiresIn: 3600 })),
    revoke: vi.fn(async () => {}),
    deviceShow: vi.fn(async () => null),
    deviceDecide: vi.fn(async () => false),
    tokenActor: vi.fn(async () => null),
    ...overrides,
  };
}

const form = (fields: Record<string, string>) => new URLSearchParams(fields);
const VERIFIER = "v".repeat(43);

describe("codes", () => {
  it("draws user codes in the form ABCD-EFGH and reads them back however typed", () => {
    const code = newUserCode();
    expect(code).toMatch(/^[BCDFGHJKLMNPQRSTVWXZ]{4}-[BCDFGHJKLMNPQRSTVWXZ]{4}$/);
    expect(normalizeUserCode(code.toLowerCase().replace("-", " "))).toBe(code);
    expect(normalizeUserCode("ABCD-EFGH")).toBeNull(); // vowels never appear
  });

  it("computes PKCE S256 as RFC 7636's example does", () => {
    expect(s256Challenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")).toBe(
      "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
    );
  });
});

describe("redirect addresses", () => {
  it("takes https and loopback http, nothing else", () => {
    expect(redirectUriProblem("https://claude.ai/api/mcp/auth_callback")).toBeNull();
    expect(redirectUriProblem("https://claude.com/api/mcp/auth_callback")).toBeNull();
    expect(redirectUriProblem("http://localhost:33418/callback")).toBeNull();
    expect(redirectUriProblem("http://127.0.0.1:5000/callback")).toBeNull();
    for (const bad of [
      "http://evil.example/cb",
      "cursor://x/cb",
      "javascript:alert(1)",
      "https://a/#x",
      "nope",
    ]) {
      expect(redirectUriProblem(bad), bad).not.toBeNull();
    }
  });

  it("matches a loopback address on any port, others exactly", () => {
    expect(redirectAllowed(CLI.redirectUris, "http://127.0.0.1:49152/callback")).toBe(true);
    expect(redirectAllowed(CLI.redirectUris, "http://127.0.0.1:49152/other")).toBe(false);
    expect(redirectAllowed(CLI.redirectUris, "http://localhost:49152/callback")).toBe(false);
    expect(redirectAllowed(MCP.redirectUris, "https://claude.ai/api/mcp/auth_callback")).toBe(true);
    expect(redirectAllowed(MCP.redirectUris, "https://claude.ai/api/mcp/auth_callback2")).toBe(
      false,
    );
  });
});

describe("resources", () => {
  it("accepts the gateway and the MCP server, nothing else", () => {
    expect(acceptedResource("https://mcp.aiku.kr/mcp", ORIGIN)).toBe("https://mcp.aiku.kr/mcp");
    expect(acceptedResource("https://aiku.kr/", ORIGIN)).toBe("https://aiku.kr");
    expect(acceptedResource("https://evil.example/mcp", ORIGIN)).toBeNull();
    expect(acceptedResource("http://localhost:8787/mcp", ORIGIN)).toBeNull();
    expect(acceptedResource("http://localhost:8787/mcp", "http://localhost:3000")).toBe(
      "http://localhost:8787/mcp",
    );
  });
});

describe("metadata", () => {
  it("names the endpoints under the issuer", () => {
    const metadata = authorizationServerMetadata(ORIGIN);
    expect(metadata).toMatchObject({
      issuer: ORIGIN,
      token_endpoint: `${ORIGIN}/api/oauth/token`,
      device_authorization_endpoint: `${ORIGIN}/api/oauth/device`,
      code_challenge_methods_supported: ["S256"],
      grant_types_supported: ["authorization_code", "refresh_token", DEVICE_GRANT],
    });
  });
});

describe("device authorization", () => {
  it("answers with the codes and where to enter them", async () => {
    const store = fakeStore();
    const reply = await deviceAuthorization(
      form({ client_id: "aiku-cli", device_name: "노트북" }),
      { origin: ORIGIN },
      store,
      () => ({ deviceCode: "device-1", userCode: "BCDF-GHJK" }),
    );
    expect(reply).toEqual({
      status: 200,
      body: {
        device_code: "device-1",
        user_code: "BCDF-GHJK",
        verification_uri: `${ORIGIN}/cli`,
        verification_uri_complete: `${ORIGIN}/cli?code=BCDF-GHJK`,
        expires_in: 600,
        interval: 5,
      },
    });
    expect(store.startDevice).toHaveBeenCalledWith({
      deviceCodeHash: sha256Hex("device-1"),
      userCodeHash: sha256Hex("BCDF-GHJK"),
      clientId: "aiku-cli",
      deviceName: "노트북",
      resource: null,
    });
  });

  it("draws another user code when one is taken", async () => {
    const startDevice = vi
      .fn()
      .mockRejectedValueOnce(new OAuthTakenError())
      .mockResolvedValue({ expiresIn: 600, interval: 5 });
    const reply = await deviceAuthorization(
      form({ client_id: "aiku-cli" }),
      { origin: ORIGIN },
      fakeStore({ startDevice }),
    );
    expect(reply.status).toBe(200);
    expect(startDevice).toHaveBeenCalledTimes(2);
  });

  it("refuses a client that may not use the grant", async () => {
    const store = fakeStore({ startDevice: async () => null });
    expect(
      await deviceAuthorization(form({ client_id: "mcp_x" }), { origin: ORIGIN }, store),
    ).toMatchObject({
      status: 401,
      body: { error: "invalid_client" },
    });
  });
});

describe("token endpoint", () => {
  const mint = () => ({
    accessToken: "aiku_at_x",
    refreshToken: "aiku_rt_x",
    hashes: { accessHash: "a", refreshHash: "r" },
  });

  it("exchanges a code with its verifier", async () => {
    const store = fakeStore();
    const reply = await tokenGrant(
      form({
        grant_type: "authorization_code",
        client_id: "mcp_x",
        code: "code-1",
        redirect_uri: "https://claude.ai/api/mcp/auth_callback",
        code_verifier: VERIFIER,
        resource: "https://mcp.aiku.kr/mcp",
      }),
      { origin: ORIGIN },
      store,
      mint,
    );
    expect(reply).toEqual({
      status: 200,
      body: {
        access_token: "aiku_at_x",
        token_type: "Bearer",
        expires_in: 3600,
        refresh_token: "aiku_rt_x",
        scope: "ops",
      },
    });
    expect(store.exchangeCode).toHaveBeenCalledWith(
      {
        codeHash: sha256Hex("code-1"),
        clientId: "mcp_x",
        redirectUri: "https://claude.ai/api/mcp/auth_callback",
        codeChallenge: s256Challenge(VERIFIER),
        resource: "https://mcp.aiku.kr/mcp",
      },
      { accessHash: "a", refreshHash: "r" },
    );
  });

  it("says invalid_grant for a code that does not work", async () => {
    const store = fakeStore({ exchangeCode: async () => null });
    const reply = await tokenGrant(
      form({
        grant_type: "authorization_code",
        client_id: "mcp_x",
        code: "c",
        redirect_uri: "https://x",
        code_verifier: VERIFIER,
      }),
      { origin: ORIGIN },
      store,
    );
    expect(reply).toMatchObject({ status: 400, body: { error: "invalid_grant" } });
  });

  it("answers device polls as RFC 8628 says", async () => {
    for (const [status, error] of [
      ["pending", "authorization_pending"],
      ["slow_down", "slow_down"],
      ["expired", "expired_token"],
      ["denied", "access_denied"],
      ["invalid", "invalid_grant"],
    ] as const) {
      const store = fakeStore({ pollDevice: async () => ({ status }) });
      const reply = await tokenGrant(
        form({ grant_type: DEVICE_GRANT, client_id: "aiku-cli", device_code: "d" }),
        { origin: ORIGIN },
        store,
      );
      expect(reply, status).toMatchObject({ status: 400, body: { error } });
    }
    const approved = fakeStore({
      pollDevice: async () => ({ status: "approved", expiresIn: 3600 }),
    });
    expect(
      await tokenGrant(
        form({ grant_type: DEVICE_GRANT, client_id: "aiku-cli", device_code: "d" }),
        { origin: ORIGIN },
        approved,
      ),
    ).toMatchObject({ status: 200, body: { token_type: "Bearer", scope: "ops" } });
  });

  it("rotates a refresh token for the client it was issued to", async () => {
    const store = fakeStore();
    const reply = await tokenGrant(
      form({ grant_type: "refresh_token", client_id: "aiku-cli", refresh_token: "aiku_rt_old" }),
      { origin: ORIGIN },
      store,
      mint,
    );
    expect(reply.status).toBe(200);
    expect(store.refresh).toHaveBeenCalledWith(
      { refreshHash: sha256Hex("aiku_rt_old"), clientId: "aiku-cli", resource: null },
      { accessHash: "a", refreshHash: "r" },
    );
  });

  it("refuses what it cannot serve", async () => {
    const store = fakeStore();
    const ask = (fields: Record<string, string>) =>
      tokenGrant(form(fields), { origin: ORIGIN }, store);
    expect(await ask({})).toMatchObject({ status: 400, body: { error: "invalid_request" } });
    expect(await ask({ grant_type: "password", client_id: "aiku-cli" })).toMatchObject({
      body: { error: "unsupported_grant_type" },
    });
    expect(await ask({ grant_type: "refresh_token", refresh_token: "x" })).toMatchObject({
      body: { error: "invalid_request" },
    });
    expect(
      await ask({ grant_type: "refresh_token", client_id: "nobody", refresh_token: "x" }),
    ).toMatchObject({
      status: 401,
      body: { error: "invalid_client" },
    });
    expect(
      await ask({
        grant_type: "refresh_token",
        client_id: "aiku-cli",
        refresh_token: "x",
        resource: "https://evil.example",
      }),
    ).toMatchObject({ body: { error: "invalid_target" } });
  });
});

describe("registration", () => {
  it("registers a public client with Claude's addresses", async () => {
    const store = fakeStore();
    const reply = await registerClient(
      {
        client_name: "Claude",
        redirect_uris: [
          "https://claude.ai/api/mcp/auth_callback",
          "http://localhost:33418/callback",
        ],
        token_endpoint_auth_method: "none",
      },
      store,
      () => "mcp_new",
    );
    expect(reply).toMatchObject({
      status: 201,
      body: { client_id: "mcp_new", token_endpoint_auth_method: "none", client_name: "Claude" },
    });
    expect(store.registerClient).toHaveBeenCalledWith("mcp_new", "Claude", [
      "https://claude.ai/api/mcp/auth_callback",
      "http://localhost:33418/callback",
    ]);
  });

  it("refuses confidential clients and other addresses", async () => {
    const store = fakeStore();
    expect(
      await registerClient(
        {
          redirect_uris: ["https://a.example/cb"],
          token_endpoint_auth_method: "client_secret_basic",
        },
        store,
      ),
    ).toMatchObject({ status: 400, body: { error: "invalid_client_metadata" } });
    expect(await registerClient({ redirect_uris: ["http://a.example/cb"] }, store)).toMatchObject({
      status: 400,
      body: { error: "invalid_redirect_uri" },
    });
    expect(await registerClient({}, store)).toMatchObject({ status: 400 });
    expect(store.registerClient).not.toHaveBeenCalled();
  });
});

describe("revocation", () => {
  it("revokes by hash and always answers 200", async () => {
    const store = fakeStore();
    expect(await revokeToken(form({ token: "aiku_at_x" }), store)).toEqual({ status: 200 });
    expect(store.revoke).toHaveBeenCalledWith(sha256Hex("aiku_at_x"));
    expect(await revokeToken(form({}), store)).toEqual({ status: 200 });
  });
});

describe("authorize request", () => {
  const base = {
    client_id: "mcp_x",
    redirect_uri: "https://claude.ai/api/mcp/auth_callback",
    response_type: "code",
    code_challenge: s256Challenge(VERIFIER),
    code_challenge_method: "S256",
    state: "s1",
  };
  const check = (params: Record<string, string>) =>
    checkAuthorizeRequest(params, fakeStore().client, { origin: ORIGIN });

  it("shows the consent card for a good request", async () => {
    expect(await check({ ...base, resource: "https://mcp.aiku.kr/mcp" })).toEqual({
      kind: "ok",
      request: {
        clientId: "mcp_x",
        clientName: "Claude",
        redirectUri: base.redirect_uri,
        codeChallenge: base.code_challenge,
        state: "s1",
        resource: "https://mcp.aiku.kr/mcp",
      },
    });
  });

  it("never redirects for an unknown client or address", async () => {
    expect((await check({ ...base, client_id: "nobody" })).kind).toBe("error");
    expect((await check({ ...base, redirect_uri: "https://evil.example/cb" })).kind).toBe("error");
  });

  it("sends other faults back to the app", async () => {
    const plain = await check({ ...base, code_challenge_method: "plain" });
    expect(plain).toMatchObject({ kind: "redirect" });
    const url = new URL((plain as { to: string }).to);
    expect(url.searchParams.get("error")).toBe("invalid_request");
    expect(url.searchParams.get("state")).toBe("s1");
    expect(await check({ ...base, resource: "https://evil.example" })).toMatchObject({
      kind: "redirect",
    });
  });
});
