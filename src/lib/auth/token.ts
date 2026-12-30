import { jwtVerify, SignJWT } from "jose";

// Two stateless HS256-signed JWTs in HttpOnly cookies, each with a member id as
// its subject and an audience of its own, so one is never taken for the other:
// the admin session, and the file pass that opens members' files. Kept free of
// server-only imports so proxy.ts can verify the first too; the server also
// re-checks the member in the database (lib/auth/session.ts, lib/auth/file-access.ts).

export const SESSION_COOKIE = "aiku_session";
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 8;

export const FILE_PASS_COOKIE = "aiku_files";
export const FILE_PASS_MAX_AGE_SECONDS = 60 * 60 * 24 * 7;
/** A pass this old is replaced by a new one, so a member who keeps coming never runs out. */
const FILE_PASS_RENEW_AFTER_SECONDS = 60 * 60 * 24;

const ISSUER = "aiku";
const ADMIN = "aiku-admin";
const FILES = "aiku-files";

const keyFrom = (secret: string) => new TextEncoder().encode(secret);

const sign = (memberId: string, audience: string, seconds: number, secret: string) =>
  new SignJWT({})
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(memberId)
    .setIssuer(ISSUER)
    .setAudience(audience)
    .setIssuedAt()
    .setExpirationTime(`${seconds}s`)
    .sign(keyFrom(secret));

async function verify(token: string | undefined, audience: string, secret: string | undefined) {
  if (!token || !secret) return null;
  try {
    const { payload } = await jwtVerify(token, keyFrom(secret), {
      issuer: ISSUER,
      audience,
      algorithms: ["HS256"],
    });
    return payload.sub ? { memberId: payload.sub, issuedAt: payload.iat ?? 0 } : null;
  } catch {
    return null;
  }
}

export const signSessionToken = (memberId: string, secret: string) =>
  sign(memberId, ADMIN, SESSION_MAX_AGE_SECONDS, secret);

/** The member id in a valid, unexpired session token; null otherwise. */
export const verifySessionToken = async (token: string | undefined, secret: string | undefined) =>
  (await verify(token, ADMIN, secret))?.memberId ?? null;

export const signFilePass = (memberId: string, secret: string) =>
  sign(memberId, FILES, FILE_PASS_MAX_AGE_SECONDS, secret);

/** The member id in a valid, unexpired file pass and whether it is due for renewal; else null. */
export async function verifyFilePass(token: string | undefined, secret: string | undefined) {
  const pass = await verify(token, FILES, secret);
  return (
    pass && {
      memberId: pass.memberId,
      stale: Date.now() / 1000 - pass.issuedAt > FILE_PASS_RENEW_AFTER_SECONDS,
    }
  );
}
