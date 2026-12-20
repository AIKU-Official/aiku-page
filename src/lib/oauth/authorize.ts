import { isCodeChallenge } from "./codes";
import type { OAuthClient } from "./endpoints";
import { redirectAllowed, redirectWith } from "./redirect";
import { acceptedResource } from "./resource";

/**
 * Reading a request to /oauth/authorize (RFC 6749 §4.1.1 with PKCE). Shared by
 * the page, which shows the consent card, and the action that approves it, so
 * both judge the request alike.
 */

export type AuthorizeRequest = {
  clientId: string;
  clientName: string;
  redirectUri: string;
  codeChallenge: string;
  state: string | null;
  resource: string | null;
};

/**
 * - ok: show the consent card.
 * - redirect: tell the client what was wrong at its own address (RFC 6749 §4.1.2.1).
 * - error: the client or its address cannot be trusted, so the page says so and
 *   sends nobody anywhere.
 */
export type AuthorizeCheck =
  | { kind: "ok"; request: AuthorizeRequest }
  | { kind: "redirect"; to: string }
  | { kind: "error"; message: string };

type Params = Record<string, string | string[] | undefined>;

const one = (params: Params, key: string) => {
  const value = params[key];
  return typeof value === "string" && value.trim() ? value.trim() : null;
};

export async function checkAuthorizeRequest(
  params: Params,
  client: (id: string) => Promise<OAuthClient | null>,
  context: { origin: string; mcpResource?: string },
): Promise<AuthorizeCheck> {
  const clientId = one(params, "client_id");
  const found = clientId ? await client(clientId) : null;
  if (!found) {
    return {
      kind: "error",
      message: "등록되지 않은 앱의 요청입니다. 앱에서 연결을 다시 시작해 주세요.",
    };
  }
  const redirectUri =
    one(params, "redirect_uri") ?? (found.redirectUris.length === 1 ? found.redirectUris[0] : null);
  if (!redirectUri || !redirectAllowed(found.redirectUris, redirectUri)) {
    return { kind: "error", message: "이 앱에 등록되지 않은 주소로 돌아가려는 요청입니다." };
  }
  const state = one(params, "state");
  const fail = (error: string, description: string): AuthorizeCheck => ({
    kind: "redirect",
    to: redirectWith(redirectUri, {
      error,
      error_description: description,
      state: state ?? undefined,
    }),
  });
  if (one(params, "response_type") !== "code") {
    return fail("unsupported_response_type", "Only response_type=code is supported.");
  }
  const codeChallenge = one(params, "code_challenge");
  if (
    !codeChallenge ||
    one(params, "code_challenge_method") !== "S256" ||
    !isCodeChallenge(codeChallenge)
  ) {
    return fail("invalid_request", "PKCE with code_challenge_method=S256 is required.");
  }
  const requested = one(params, "resource");
  const resource = requested
    ? acceptedResource(requested, context.origin, context.mcpResource)
    : null;
  if (requested && !resource) return fail("invalid_target", "This resource is not served here.");
  return {
    kind: "ok",
    request: {
      clientId: found.id,
      clientName: found.name,
      redirectUri,
      codeChallenge,
      state,
      resource,
    },
  };
}
