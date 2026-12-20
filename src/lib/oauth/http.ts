import type { OAuthReply } from "./endpoints";

/**
 * The HTTP side of the OAuth endpoints. They hold no cookies and answer any
 * origin, so a browser-based MCP client may call them too.
 */

/** The address this request reached: https://aiku.kr in production, localhost in development. */
export const requestOrigin = (request: Request) => new URL(request.url).origin;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type, MCP-Protocol-Version",
  "Access-Control-Max-Age": "86400",
};

/** The parameters of a form-encoded request (OAuth's own encoding); JSON is read too. */
export async function readParams(request: Request): Promise<URLSearchParams> {
  const type = request.headers.get("content-type") ?? "";
  if (type.includes("application/json")) {
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(body ?? {})) {
      if (typeof value === "string" || typeof value === "number") params.set(key, String(value));
    }
    return params;
  }
  return new URLSearchParams(await request.text().catch(() => ""));
}

/** An endpoint's answer as a Response, never cached (RFC 6749 §5.1). */
export function oauthResponse(reply: OAuthReply): Response {
  const headers = { ...CORS, "Cache-Control": "no-store", Pragma: "no-cache" };
  return reply.body === undefined
    ? new Response(null, { status: reply.status, headers })
    : Response.json(reply.body, { status: reply.status, headers });
}

/** The answer to a browser's preflight. */
export const corsPreflight = () => new Response(null, { status: 204, headers: CORS });

/** Logs an unexpected failure and answers with RFC 6749's server_error. */
export function serverError(where: string, error: unknown): Response {
  console.error(`[oauth ${where}]`, error);
  return oauthResponse({ status: 500, body: { error: "server_error" } });
}
