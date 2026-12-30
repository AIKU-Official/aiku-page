import "server-only";

import { unwrap } from "@/lib/actions/admin-action";
import type { createAdminClient } from "@/lib/supabase/admin-client";

type Db = ReturnType<typeof createAdminClient>;

/**
 * A member's access level, highest first, as the database's
 * member_access_level() decides it (supabase/migrations/20261231000080_handover.sql):
 * root (listed in access.roots, whatever their position), president (회장 or
 * 부회장 of the generation in office), tech (its 기술학술부장), recruiting (the same
 * officers of the next generation, and of the last one until the next has joined),
 * member (anyone else on the roster). All but root and member can also be given without
 * the position, while the generation is in office (access.set). A generation takes
 * office on the first day of its first season, or the day set by generations.handover.
 */
export const ACCESS_LEVELS = ["root", "president", "tech", "recruiting", "member"] as const;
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
 * the generation in office, or given their rights. No separate admin account exists, and on
 * the day the next generation takes office the former officers' rights end by themselves;
 * a root keeps them. 기술학술부장 is not an admin of the site.
 */
export async function isSiteAdmin(db: Db, memberId: string): Promise<boolean> {
  return isAdminLevel(await accessLevel(db, memberId));
}

export const isAdminLevel = (level: AccessLevel | null) =>
  level === "root" || level === "president";

/** Whether a level opens the recruiting page: every one above a member's. */
export const mayRecruit = (level: AccessLevel | null) => level !== null && level !== "member";
