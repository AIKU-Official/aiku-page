import { isFileAddress } from "@/lib/storage/file-url";

/**
 * Where to go back to after signing in, for pages that send a signed-out
 * visitor to /login and want them back (/cli, /oauth/authorize, a file). Only a path on
 * this site is accepted, so the login page cannot be used to send anyone away.
 */

const KEY = "aiku-login-return";

/** The path when it is one on this site ("/cli?code=…"), else null. */
export function safeReturnPath(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 2000) return null;
  return /^\/(?![/\\])/.test(value) ? value : null;
}

/** Pages for the site's admins only (proxy.ts), so signing in alone does not open them. */
export const isAdminPath = (path: string) => /^\/(admin|attendance|points)(?![\w-])/.test(path);

/** The login page, coming back to `path` afterwards. */
export const loginHref = (path: string) => `/login?next=${encodeURIComponent(path)}`;

const session = (): Storage | null => {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
};

/** Keeps the path across a Google or GitHub sign-in, which leaves the site and comes back. */
export function rememberReturnPath(path: string | null) {
  if (path) session()?.setItem(KEY, path);
  else session()?.removeItem(KEY);
}

/** The path kept by rememberReturnPath, removed as it is read. */
export function takeReturnPath(): string | null {
  const path = session()?.getItem(KEY) ?? null;
  session()?.removeItem(KEY);
  return safeReturnPath(path);
}

/**
 * Goes to a path after signing in. A file is not a page the router can show, so
 * the browser itself opens it.
 */
export function returnTo(router: { replace(href: string): void }, path: string) {
  if (isFileAddress(path)) window.location.replace(path);
  else router.replace(path);
}
