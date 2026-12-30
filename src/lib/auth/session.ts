import "server-only";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { publicEnv } from "@/lib/env.public";
import { serverEnv } from "@/lib/env.server";
import { accessLevel, isAdminLevel } from "@/lib/members/officers";
import { createAdminClient } from "@/lib/supabase/admin-client";

import { loginHref } from "./return-to";
import {
  FILE_PASS_COOKIE,
  FILE_PASS_MAX_AGE_SECONDS,
  SESSION_COOKIE,
  SESSION_MAX_AGE_SECONDS,
  signFilePass,
  signSessionToken,
  verifyFilePass,
  verifySessionToken,
} from "./token";

// Admins are the roots and the newest generation's 회장 and 부회장
// (isAdminLevel). Signing in as one of them issues this session
// (actions/auth.ts); it holds their member id and is honoured only while they
// are still an admin.

/** `root`: may also open the database itself (/admin); the officers run the society from /manage. */
export type AdminSession = { memberId: string; root: boolean };

export async function getAdminSession(): Promise<AdminSession | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const memberId = await verifySessionToken(token, serverEnv().SESSION_SECRET);
  if (!memberId) return null;
  const level = await accessLevel(createAdminClient(), memberId);
  return isAdminLevel(level) ? { memberId, root: level === "root" } : null;
}

/** For the page at `path`: sends anyone who is not an admin to the member sign-in page. */
export async function requireAdmin(path: string): Promise<AdminSession> {
  const session = await getAdminSession();
  if (!session) {
    redirect(loginHref(path));
  }
  return session;
}

/** For the roots' own page at `path`: an officer who is not one is sent to the officers' page. */
export async function requireRoot(path: string): Promise<AdminSession> {
  const session = await requireAdmin(path);
  if (!session.root) redirect("/manage");
  return session;
}

const cookieOptions = (maxAge: number) => ({
  httpOnly: true,
  sameSite: "lax" as const,
  // Secure whenever the site is served over HTTPS (production, previews).
  secure: publicEnv.siteUrl.startsWith("https://"),
  path: "/",
  maxAge,
});

export async function startAdminSession(memberId: string): Promise<void> {
  const token = await signSessionToken(memberId, serverEnv().SESSION_SECRET);
  (await cookies()).set(SESSION_COOKIE, token, cookieOptions(SESSION_MAX_AGE_SECONDS));
}

export async function endAdminSession(): Promise<void> {
  (await cookies()).delete(SESSION_COOKIE);
}

/**
 * Members sign in with a token the browser keeps to itself, which a picture or a
 * download link cannot send. So the server also leaves a cookie that names the
 * member, the file pass; it opens files only (lib/storage/access.ts).
 */
export async function filePassMember(): Promise<string | null> {
  const token = (await cookies()).get(FILE_PASS_COOKIE)?.value;
  return (await verifyFilePass(token, serverEnv().SESSION_SECRET))?.memberId ?? null;
}

/** Gives the browser a file pass for this member, unless it has one that is not old yet. */
export async function renewFilePass(memberId: string): Promise<void> {
  const secret = serverEnv().SESSION_SECRET;
  const jar = await cookies();
  const pass = await verifyFilePass(jar.get(FILE_PASS_COOKIE)?.value, secret);
  if (pass?.memberId === memberId && !pass.stale) return;
  const token = await signFilePass(memberId, secret);
  jar.set(FILE_PASS_COOKIE, token, cookieOptions(FILE_PASS_MAX_AGE_SECONDS));
}

export async function endFilePass(): Promise<void> {
  const jar = await cookies();
  if (jar.has(FILE_PASS_COOKIE)) jar.delete(FILE_PASS_COOKIE);
}
