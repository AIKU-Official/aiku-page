"use server";

import { endAdminSession, endFilePass, startAdminSession } from "@/lib/auth/session";
import { isAdminLevel, mayRecruit } from "@/lib/members/access";
import { accessLevel } from "@/lib/members/access-level";
import { signedInMember } from "@/lib/members/signed-in";
import { createAdminClient } from "@/lib/supabase/admin-client";

export type AdminRights = { admin: boolean; root: boolean; recruiting: boolean };

/**
 * Called by the browser whenever the signed-in account is known: an admin
 * (isAdminLevel) gets the admin session, anyone else has it cleared; a member gets
 * their file pass (signedInMember), any other account loses it. Returns whether the
 * account is an admin, a root, and may work on the recruiting, for showing the links to their pages.
 */
export async function syncAdminSession(accessToken: unknown): Promise<AdminRights> {
  const db = createAdminClient();
  const memberId = await signedInMember(db, String(accessToken ?? ""));
  const level = memberId ? await accessLevel(db, memberId) : null;
  if (memberId && isAdminLevel(level)) {
    await startAdminSession(memberId);
    return { admin: true, root: level === "root", recruiting: true };
  }
  await endAdminSession();
  if (!memberId) await endFilePass();
  return { admin: false, root: false, recruiting: mayRecruit(level) };
}

/** Clears the admin session and the file pass; the browser calls it when signing out. */
export async function clearSessions(): Promise<void> {
  await endAdminSession();
  await endFilePass();
}
