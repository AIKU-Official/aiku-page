"use server";

import { runAction } from "@/lib/actions/run-action";
import { AccountRepository } from "@/lib/auth/accounts";
import { Anyone } from "@/lib/auth/callers";
import { type AdminRights, endSessions, syncSessions } from "@/lib/auth/session";

/**
 * Called by the browser whenever the signed-in account is known: its sessions are brought
 * in line with the member it belongs to (syncSessions), and what they may open is answered.
 */
export async function syncAdminSession(accessToken: unknown): Promise<AdminRights> {
  const rights = await runAction({ by: new Anyone(), log: "sessions" }, async () =>
    syncSessions(await new AccountRepository().memberOf(String(accessToken ?? ""))),
  );
  // Rights that could not be read are not rights lost: the browser keeps those it knew.
  if (!rights.ok) throw new Error(rights.message);
  return rights.data;
}

/** Clears the admin session and the file pass; the browser calls it when signing out. */
export async function clearSessions(): Promise<void> {
  await runAction({ by: new Anyone(), log: "sessions" }, endSessions);
}
