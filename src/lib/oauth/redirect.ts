/**
 * Where an authorization code may be sent: any https address, or a loopback
 * http address (a native app such as Claude Code listening on this computer,
 * RFC 8252). Nothing else: no plain http to other hosts, no custom schemes.
 */

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

const parse = (value: string): URL | null => {
  try {
    return new URL(value);
  } catch {
    return null;
  }
};

const isLoopback = (url: URL) => url.protocol === "http:" && LOOPBACK.has(url.hostname);

/** Why a redirect address cannot be registered, in Korean; null when it can. */
export function redirectUriProblem(value: string): string | null {
  const url = value.length <= 500 ? parse(value) : null;
  if (!url) return `주소가 올바르지 않습니다: ${value.slice(0, 100)}`;
  if (url.hash) return `주소에 #은 넣을 수 없습니다: ${value}`;
  if (url.username || url.password) return `주소에 계정 정보는 넣을 수 없습니다: ${value}`;
  if (url.protocol !== "https:" && !isLoopback(url)) {
    return `https 주소이거나 이 컴퓨터(localhost, 127.0.0.1)의 http 주소여야 합니다: ${value}`;
  }
  return null;
}

/**
 * Whether a requested redirect address is one the client registered. Exact,
 * except that a loopback address matches on any port, which a native app picks
 * when it starts (RFC 8252 §7.3).
 */
export function redirectAllowed(registered: readonly string[], requested: string): boolean {
  if (redirectUriProblem(requested)) return false;
  if (registered.includes(requested)) return true;
  const wanted = parse(requested)!;
  if (!isLoopback(wanted)) return false;
  return registered.some((entry) => {
    const url = parse(entry);
    return (
      url !== null &&
      isLoopback(url) &&
      url.hostname === wanted.hostname &&
      url.pathname === wanted.pathname &&
      url.search === wanted.search
    );
  });
}

/** The redirect address with the given answer added to its query, as RFC 6749 §4.1.2 sends it. */
export function redirectWith(redirectUri: string, params: Record<string, string | undefined>) {
  const url = new URL(redirectUri);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) url.searchParams.set(key, value);
  }
  return url.toString();
}
