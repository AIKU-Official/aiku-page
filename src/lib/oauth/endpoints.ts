import { z } from "zod";

import { isCodeVerifier, newToken, newUserCode, s256Challenge, sha256Hex } from "./codes";
import { redirectUriProblem } from "./redirect";
import { acceptedResource } from "./resource";

/**
 * aiku.kr's OAuth 2.1 authorization server: what each endpoint answers, apart
 * from the database (OAuthStore) so that it can be tested. The routes under
 * src/app/api/oauth and src/app/.well-known wire it to the real store. The
 * contract the CLI and the MCP server are built against: RFC 8414 metadata,
 * RFC 7591 registration, the code grant with PKCE S256, RFC 8628 device grant,
 * rotating refresh tokens, RFC 7009 revocation, RFC 8707 resources.
 */

export type OAuthClient = { id: string; name: string; redirectUris: string[]; device: boolean };
export type TokenHashes = { accessHash: string; refreshHash: string };
export type TokenActor = {
  id: string;
  name: string;
  generation: string;
  level: string;
  resource: string | null;
};
type Issued = { expiresIn: number } | null;

export type OAuthStore = {
  client(id: string): Promise<OAuthClient | null>;
  registerClient(id: string, name: string, redirectUris: string[]): Promise<void>;
  createCode(code: {
    codeHash: string;
    clientId: string;
    memberId: string;
    redirectUri: string;
    codeChallenge: string;
    resource: string | null;
  }): Promise<void>;
  exchangeCode(
    code: {
      codeHash: string;
      clientId: string;
      redirectUri: string;
      codeChallenge: string;
      resource: string | null;
    },
    tokens: TokenHashes,
  ): Promise<Issued>;
  startDevice(device: {
    deviceCodeHash: string;
    userCodeHash: string;
    clientId: string;
    deviceName: string | null;
    resource: string | null;
  }): Promise<{ expiresIn: number; interval: number } | null>;
  pollDevice(
    device: { deviceCodeHash: string; clientId: string; resource: string | null },
    tokens: TokenHashes,
  ): Promise<{
    status: "pending" | "slow_down" | "expired" | "denied" | "approved" | "invalid";
    expiresIn?: number;
  }>;
  refresh(
    token: { refreshHash: string; clientId: string; resource: string | null },
    tokens: TokenHashes,
  ): Promise<Issued>;
  revoke(tokenHash: string): Promise<void>;
  deviceShow(
    memberId: string,
    userCodeHash: string,
  ): Promise<{ clientName: string; deviceName: string | null } | null>;
  deviceDecide(memberId: string, userCodeHash: string, approve: boolean): Promise<boolean>;
  tokenActor(accessHash: string): Promise<TokenActor | null>;
};

/** A throttle in the database said no (OAUTH_TOO_MANY). */
export class OAuthBusyError extends Error {}
/** The member is not on the roster (OAUTH_NOT_A_MEMBER). */
export class OAuthNotMemberError extends Error {}
/** A user code that is already waiting (a unique violation): draw another. */
export class OAuthTakenError extends Error {}

/** An endpoint's answer, before it becomes a Response. */
export type OAuthReply = { status: number; body?: unknown };

/** Where the server runs and which MCP server it serves. */
export type OAuthContext = { origin: string; mcpResource?: string };

export const SCOPE = "ops";
export const ACCESS_PREFIX = "aiku_at_";
export const REFRESH_PREFIX = "aiku_rt_";
export const DEVICE_GRANT = "urn:ietf:params:oauth:grant-type:device_code";

/** An error as RFC 6749 §5.2 writes it; descriptions are ASCII, for developers. */
export const oauthError = (status: number, error: string, description?: string): OAuthReply => ({
  status,
  body: description ? { error, error_description: description } : { error },
});

/** RFC 8414 metadata. The issuer is the address the server was reached at. */
export function authorizationServerMetadata(origin: string) {
  return {
    issuer: origin,
    authorization_endpoint: `${origin}/oauth/authorize`,
    token_endpoint: `${origin}/api/oauth/token`,
    registration_endpoint: `${origin}/api/oauth/register`,
    revocation_endpoint: `${origin}/api/oauth/revoke`,
    device_authorization_endpoint: `${origin}/api/oauth/device`,
    response_types_supported: ["code"],
    response_modes_supported: ["query"],
    grant_types_supported: ["authorization_code", "refresh_token", DEVICE_GRANT],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    revocation_endpoint_auth_methods_supported: ["none"],
    scopes_supported: [SCOPE],
    service_documentation: `${origin}/cli`,
  };
}

const field = (params: URLSearchParams, name: string) => params.get(name)?.trim() || null;

/**
 * The resource a request names, in its stored form; undefined when it names one
 * this server does not accept.
 */
function resourceOf(params: URLSearchParams, context: OAuthContext): string | null | undefined {
  const resource = field(params, "resource");
  if (!resource) return null;
  return acceptedResource(resource, context.origin, context.mcpResource) ?? undefined;
}

const INVALID_TARGET = oauthError(400, "invalid_target", "This resource is not served here.");

/** A new pair of tokens, and their hashes for the database. */
export function mintTokens() {
  const accessToken = newToken(ACCESS_PREFIX);
  const refreshToken = newToken(REFRESH_PREFIX);
  return {
    accessToken,
    refreshToken,
    hashes: { accessHash: sha256Hex(accessToken), refreshHash: sha256Hex(refreshToken) },
  };
}

type Minted = ReturnType<typeof mintTokens>;

const tokenReply = (minted: Minted, expiresIn: number): OAuthReply => ({
  status: 200,
  body: {
    access_token: minted.accessToken,
    token_type: "Bearer",
    expires_in: expiresIn,
    refresh_token: minted.refreshToken,
    scope: SCOPE,
  },
});

/** POST /api/oauth/device (RFC 8628 §3.1). `device_name` is an optional extension shown on /cli. */
export async function deviceAuthorization(
  params: URLSearchParams,
  context: OAuthContext & { userAgent?: string | null },
  store: OAuthStore,
  draw: () => { deviceCode: string; userCode: string } = () => ({
    deviceCode: newToken(),
    userCode: newUserCode(),
  }),
): Promise<OAuthReply> {
  const clientId = field(params, "client_id");
  if (!clientId) return oauthError(400, "invalid_request", "client_id is required.");
  const resource = resourceOf(params, context);
  if (resource === undefined) return INVALID_TARGET;
  const deviceName = field(params, "device_name") ?? context.userAgent?.trim() ?? null;

  // A user code already waiting is drawn again; a collision twice running is all but impossible.
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const { deviceCode, userCode } = draw();
    try {
      const started = await store.startDevice({
        deviceCodeHash: sha256Hex(deviceCode),
        userCodeHash: sha256Hex(userCode),
        clientId,
        deviceName: deviceName ? deviceName.slice(0, 80) : null,
        resource,
      });
      if (!started)
        return oauthError(401, "invalid_client", "Unknown client, or not a device client.");
      const verificationUri = `${context.origin}/cli`;
      return {
        status: 200,
        body: {
          device_code: deviceCode,
          user_code: userCode,
          verification_uri: verificationUri,
          verification_uri_complete: `${verificationUri}?code=${userCode}`,
          expires_in: started.expiresIn,
          interval: started.interval,
        },
      };
    } catch (error) {
      if (!(error instanceof OAuthTakenError)) throw error;
    }
  }
  return oauthError(503, "temporarily_unavailable");
}

/** POST /api/oauth/token: the code, device and refresh grants. */
export async function tokenGrant(
  params: URLSearchParams,
  context: OAuthContext,
  store: OAuthStore,
  mint: () => Minted = mintTokens,
): Promise<OAuthReply> {
  const grantType = field(params, "grant_type");
  if (!grantType) return oauthError(400, "invalid_request", "grant_type is required.");
  if (!["authorization_code", "refresh_token", DEVICE_GRANT].includes(grantType)) {
    return oauthError(400, "unsupported_grant_type");
  }
  const clientId = field(params, "client_id");
  if (!clientId) return oauthError(400, "invalid_request", "client_id is required.");
  const resource = resourceOf(params, context);
  if (resource === undefined) return INVALID_TARGET;
  if (!(await store.client(clientId))) {
    return oauthError(401, "invalid_client", "Unknown client.");
  }
  const minted = mint();

  if (grantType === "authorization_code") {
    const code = field(params, "code");
    const redirectUri = field(params, "redirect_uri");
    const verifier = field(params, "code_verifier");
    if (!code || !redirectUri || !verifier) {
      return oauthError(
        400,
        "invalid_request",
        "code, redirect_uri and code_verifier are required.",
      );
    }
    if (!isCodeVerifier(verifier)) {
      return oauthError(400, "invalid_request", "code_verifier is malformed.");
    }
    const issued = await store.exchangeCode(
      {
        codeHash: sha256Hex(code),
        clientId,
        redirectUri,
        codeChallenge: s256Challenge(verifier),
        resource,
      },
      minted.hashes,
    );
    return issued
      ? tokenReply(minted, issued.expiresIn)
      : oauthError(400, "invalid_grant", "The code is invalid, expired or already used.");
  }

  if (grantType === DEVICE_GRANT) {
    const deviceCode = field(params, "device_code");
    if (!deviceCode) return oauthError(400, "invalid_request", "device_code is required.");
    const polled = await store.pollDevice(
      { deviceCodeHash: sha256Hex(deviceCode), clientId, resource },
      minted.hashes,
    );
    switch (polled.status) {
      case "approved":
        return tokenReply(minted, polled.expiresIn ?? 3600);
      case "pending":
        return oauthError(400, "authorization_pending");
      case "slow_down":
        return oauthError(400, "slow_down");
      case "expired":
        return oauthError(400, "expired_token");
      case "denied":
        return oauthError(400, "access_denied");
      default:
        return oauthError(400, "invalid_grant", "Unknown device_code.");
    }
  }

  const refreshToken = field(params, "refresh_token");
  if (!refreshToken) return oauthError(400, "invalid_request", "refresh_token is required.");
  const issued = await store.refresh(
    { refreshHash: sha256Hex(refreshToken), clientId, resource },
    minted.hashes,
  );
  return issued
    ? tokenReply(minted, issued.expiresIn)
    : oauthError(400, "invalid_grant", "The refresh token is invalid, expired or revoked.");
}

const registrationSchema = z.object({
  client_name: z.string().optional(),
  redirect_uris: z.array(z.string()).min(1).max(10),
  grant_types: z.array(z.string()).optional(),
  response_types: z.array(z.string()).optional(),
  token_endpoint_auth_method: z.string().optional(),
});

/** POST /api/oauth/register (RFC 7591): public clients of the code grant only. */
export async function registerClient(
  body: unknown,
  store: OAuthStore,
  drawId: () => string = () => `mcp_${newToken().slice(0, 32)}`,
): Promise<OAuthReply> {
  const parsed = registrationSchema.safeParse(body);
  if (!parsed.success) {
    return oauthError(400, "invalid_client_metadata", "redirect_uris (1 to 10) is required.");
  }
  const metadata = parsed.data;
  if ((metadata.token_endpoint_auth_method ?? "none") !== "none") {
    return oauthError(400, "invalid_client_metadata", "Only public clients (none) are supported.");
  }
  const grantTypes = metadata.grant_types ?? ["authorization_code", "refresh_token"];
  if (grantTypes.some((grant) => grant !== "authorization_code" && grant !== "refresh_token")) {
    return oauthError(400, "invalid_client_metadata", "Only authorization_code and refresh_token.");
  }
  if ((metadata.response_types ?? ["code"]).some((type) => type !== "code")) {
    return oauthError(400, "invalid_client_metadata", "Only the code response type.");
  }
  if (metadata.redirect_uris.some((uri) => redirectUriProblem(uri))) {
    return oauthError(
      400,
      "invalid_redirect_uri",
      "Redirect URIs must be https, or http on localhost or 127.0.0.1.",
    );
  }
  const name = metadata.client_name?.trim().slice(0, 80) || "이름 없는 앱";
  const id = drawId();
  try {
    await store.registerClient(id, name, metadata.redirect_uris);
  } catch (error) {
    if (error instanceof OAuthBusyError) {
      return oauthError(429, "temporarily_unavailable", "Too many registrations; try later.");
    }
    throw error;
  }
  return {
    status: 201,
    body: {
      client_id: id,
      client_id_issued_at: Math.floor(Date.now() / 1000),
      client_name: name,
      redirect_uris: metadata.redirect_uris,
      grant_types: grantTypes,
      response_types: ["code"],
      token_endpoint_auth_method: "none",
      scope: SCOPE,
    },
  };
}

/** POST /api/oauth/revoke (RFC 7009): ends the sign-in a token belongs to. Always 200. */
export async function revokeToken(params: URLSearchParams, store: OAuthStore): Promise<OAuthReply> {
  const token = field(params, "token");
  if (token) await store.revoke(sha256Hex(token));
  return { status: 200 };
}
