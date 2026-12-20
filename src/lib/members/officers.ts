import "server-only";

import { unwrap } from "@/lib/actions/admin-action";
import type { createAdminClient } from "@/lib/supabase/admin-client";

type Db = ReturnType<typeof createAdminClient>;

/**
 * A member's access level, highest first, as the database's
 * member_access_level() decides it (supabase/migrations/20261221000030_access_levels.sql):
 * root (listed in access.roots, whatever their position), president (회장 or
 * 부회장 of the newest generation), tech (기술학술부장 of the newest
 * generation), member (anyone else on the roster).
 */
export const ACCESS_LEVELS = ["root", "president", "tech", "member"] as const;
export type AccessLevel = (typeof ACCESS_LEVELS)[number];

const isAccessLevel = (value: unknown): value is AccessLevel =>
  (ACCESS_LEVELS as readonly unknown[]).includes(value);

/** The member's access level; null for an id that is not on the roster. */
export async function accessLevel(db: Db, memberId: string): Promise<AccessLevel | null> {
  const level = unwrap(await db.rpc("member_access_level", { p_member: memberId }));
  return isAccessLevel(level) ? level : null;
}

/**
 * Whether a member is one of the site's admins: root, or 회장 or 부회장 of
 * the newest generation. No separate admin account exists, and when a new
 * generation is added the previous officers lose admin rights by themselves;
 * a root keeps them. 기술학술부장 is not an admin of the site.
 */
export async function isSiteAdmin(db: Db, memberId: string): Promise<boolean> {
  const level = await accessLevel(db, memberId);
  return level === "root" || level === "president";
}
