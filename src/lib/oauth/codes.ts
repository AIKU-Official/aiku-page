import { createHash, randomBytes, randomInt } from "node:crypto";

/**
 * The random strings of aiku.kr's OAuth server (src/app/api/oauth). Only their
 * SHA-256 hashes reach the database (supabase/migrations/20261221000040_oauth.sql).
 */

/** An opaque token: 32 random bytes, base64url, with a prefix that names its kind. */
export const newToken = (prefix = "") => `${prefix}${randomBytes(32).toString("base64url")}`;

/** Lower-case hex SHA-256: how codes and tokens are stored and looked up. */
export const sha256Hex = (value: string) =>
  createHash("sha256").update(value, "utf8").digest("hex");

/** PKCE's S256: BASE64URL(SHA-256(code_verifier)) (RFC 7636). */
export const s256Challenge = (verifier: string) =>
  createHash("sha256").update(verifier, "ascii").digest("base64url");

/** RFC 7636: 43 to 128 unreserved characters. */
export const isCodeVerifier = (value: string) => /^[A-Za-z0-9._~-]{43,128}$/.test(value);

/** RFC 7636: the challenge of a 32-byte verifier and longer, base64url without padding. */
export const isCodeChallenge = (value: string) => /^[A-Za-z0-9_-]{43}$/.test(value);

// Consonants only, so a code never spells a word, and none that look alike (RFC 8628 §6.1).
const USER_CODE_LETTERS = "BCDFGHJKLMNPQRSTVWXZ";

/** The code a person types on /cli: "ABCD-EFGH". 20^8 ≈ 2.6 × 10^10 of them. */
export function newUserCode(): string {
  const letters = Array.from(
    { length: 8 },
    () => USER_CODE_LETTERS[randomInt(USER_CODE_LETTERS.length)],
  );
  return `${letters.slice(0, 4).join("")}-${letters.slice(4).join("")}`;
}

/**
 * A typed user code in its one form, or null when it cannot be one. Case,
 * spaces and the dash are forgiven.
 */
export function normalizeUserCode(input: string): string | null {
  const letters = input.toUpperCase().replace(/[\s-]/g, "");
  if (letters.length !== 8 || [...letters].some((c) => !USER_CODE_LETTERS.includes(c))) {
    return null;
  }
  return `${letters.slice(0, 4)}-${letters.slice(4)}`;
}
