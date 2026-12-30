import "server-only";

import { Repository } from "@/lib/supabase/repository";
import { unwrap } from "@/lib/supabase/unwrap";

import { type AccessLevel, isAccessLevel } from "./rights";

/** Who holds which right, as the database decides it (public.member_levels). */
export class AccessRepository extends Repository {
  /**
   * The member's right; null for an id that is not on the roster. Every access on the
   * site is decided by this, never by a position or a grade.
   */
  async levelOf(memberId: string): Promise<AccessLevel | null> {
    const level = unwrap(await this.db.rpc("member_access_level", { p_member: memberId }));
    return isAccessLevel(level) ? level : null;
  }

  /**
   * Who holds the root's rights: shown as an icon beside their name wherever a member is
   * named. Rights given to anyone else apart from a position are shown on 운영자 alone.
   */
  async roots(): Promise<ReadonlySet<string>> {
    return new Set(unwrap(await this.db.rpc("root_member_ids")) ?? []);
  }
}
