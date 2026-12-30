import "server-only";

import { unwrap } from "@/lib/actions/admin-action";
import type { createAdminClient } from "@/lib/supabase/admin-client";

import { type AccessLevel, isAccessLevel, isAdminLevel } from "./access";

type Db = ReturnType<typeof createAdminClient>;

/**
 * The member's right, as the database's member_access_level() decides it
 * (supabase/migrations/20261231000120_access_rights.sql); null for an id that is
 * not on the roster. Every access on the site is decided by this, never by a
 * position or a grade.
 */
export async function accessLevel(db: Db, memberId: string): Promise<AccessLevel | null> {
  const level = unwrap(await db.rpc("member_access_level", { p_member: memberId }));
  return isAccessLevel(level) ? level : null;
}

/**
 * Whether a member is one of the site's admins: 루트 or 회장단. No separate admin
 * account exists, and on the day the next generation takes office the rights of the
 * former one's term end by themselves.
 */
export async function isSiteAdmin(db: Db, memberId: string): Promise<boolean> {
  return isAdminLevel(await accessLevel(db, memberId));
}
