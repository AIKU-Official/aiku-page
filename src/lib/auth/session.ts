import "server-only";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { AccessRepository } from "@/lib/access/repository";
import { isAdminLevel, mayRecruit } from "@/lib/access/rights";
import { publicEnv } from "@/lib/env.public";
import { serverEnv } from "@/lib/env.server";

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

// Admins are the members with the 루트 or 회장단 right (isAdminLevel). Signing in as one
// of them issues this session (actions/auth.ts); it holds their member id and is
// honoured only while they are still an admin.

/** `root`: may also open the database itself (/admin); 회장단 run the society from /manage. */
export type AdminSession = { memberId: string; root: boolean };

export async function getAdminSession(): Promise<AdminSession | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const memberId = await verifySessionToken(token, serverEnv().SESSION_SECRET);
  if (!memberId) return null;
  const level = await new AccessRepository().levelOf(memberId);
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

/** For the root's own page at `path`: any other admin is sent to 운영자. */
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

async function startAdminSession(memberId: string): Promise<void> {
  const token = await signSessionToken(memberId, serverEnv().SESSION_SECRET);
  (await cookies()).set(SESSION_COOKIE, token, cookieOptions(SESSION_MAX_AGE_SECONDS));
}

async function endAdminSession(): Promise<void> {
  (await cookies()).delete(SESSION_COOKIE);
}

/**
 * Members sign in with a token the browser keeps to itself, which a picture or a
 * download link cannot send. So the server also leaves a cookie that names the
 * member, the file pass; it opens files only (file-access.ts).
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

async function endFilePass(): Promise<void> {
  const jar = await cookies();
  if (jar.has(FILE_PASS_COOKIE)) jar.delete(FILE_PASS_COOKIE);
}

/** What an account's member may open besides the members' side, for showing the links to it. */
export type AdminRights = { admin: boolean; root: boolean; recruiting: boolean };

/**
 * Brings the browser's sessions in line with whoever its account belongs to: a member
 * gets their file pass, and an admin (isAdminLevel) the admin session; what is not
 * theirs is ended.
 */
export async function syncSessions(memberId: string | null): Promise<AdminRights> {
  if (!memberId) {
    await endSessions();
    return { admin: false, root: false, recruiting: false };
  }
  await renewFilePass(memberId);
  const level = await new AccessRepository().levelOf(memberId);
  const admin = isAdminLevel(level);
  await (admin ? startAdminSession(memberId) : endAdminSession());
  return { admin, root: level === "root", recruiting: mayRecruit(level) };
}

export async function endSessions(): Promise<void> {
  await endAdminSession();
  await endFilePass();
}
