/**
 * The resources a token may be for (RFC 8707): aiku.kr's gateway itself, and
 * the MCP server, which forwards the token to the gateway. A client that names
 * any other is refused, so a token issued for some other server cannot be
 * replayed here.
 */

/** The MCP server's resource identifier in production. AIKU_MCP_RESOURCE overrides it. */
export const MCP_RESOURCE = "https://mcp.aiku.kr/mcp";

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

const trimSlash = (value: string) => value.replace(/\/+$/, "");

/**
 * The resource in the form it is stored and compared, or null when this server
 * does not accept it. `origin` is the site's own (https://aiku.kr); while the
 * site runs on this computer, a local MCP server on any loopback port is accepted.
 */
export function acceptedResource(
  resource: string,
  origin: string,
  mcpResource: string = MCP_RESOURCE,
): string | null {
  let url: URL;
  try {
    url = new URL(resource);
  } catch {
    return null;
  }
  if (url.hash || !/^https?:$/.test(url.protocol)) return null;
  const value = trimSlash(url.toString());
  const known = [origin, `${origin}/api/ops`, mcpResource].map(trimSlash);
  if (known.includes(value)) return value;
  const local = LOOPBACK.has(new URL(origin).hostname) && LOOPBACK.has(url.hostname);
  return local ? value : null;
}
