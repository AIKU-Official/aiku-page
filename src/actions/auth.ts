"use server";

import { endAdminSession, endFilePass, startAdminSession } from "@/lib/auth/session";
import { isSiteAdmin } from "@/lib/members/officers";
import { signedInMember } from "@/lib/members/signed-in";
import { createAdminClient } from "@/lib/supabase/admin-client";

/**
 * Called by the browser whenever the signed-in account is known: an admin
 * (isSiteAdmin) gets the admin session, anyone else has it cleared; a member gets
 * their file pass (signedInMember), any other account loses it. Returns whether the
 * account is an admin, for showing the admin link.
 */
export async function syncAdminSession(accessToken: unknown): Promise<boolean> {
  const db = createAdminClient();
  const memberId = await signedInMember(db, String(accessToken ?? ""));
  if (memberId && (await isSiteAdmin(db, memberId))) {
    await startAdminSession(memberId);
    return true;
  }
  await endAdminSession();
  if (!memberId) await endFilePass();
  return false;
}

/** Clears the admin session and the file pass; the browser calls it when signing out. */
export async function clearSessions(): Promise<void> {
  await endAdminSession();
  await endFilePass();
}
