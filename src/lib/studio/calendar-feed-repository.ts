import "server-only";

import { Repository } from "@/lib/supabase/repository";
import { unwrap } from "@/lib/supabase/unwrap";

/** The keys of the members' own calendar addresses (access.calendar_feeds). */
export class CalendarFeedRepository extends Repository {
  /** The member's key, made the first time it is asked for. */
  async keyOf(memberId: string): Promise<string> {
    return made(unwrap(await this.db.rpc("calendar_feed_key", { p_member: memberId })));
  }

  /** A new key, which ends the old one. */
  async renew(memberId: string): Promise<string> {
    return made(unwrap(await this.db.rpc("calendar_feed_renew", { p_member: memberId })));
  }

  /** The member whose key this is, or null once it is nobody's. */
  async memberOf(key: string): Promise<string | null> {
    return unwrap(await this.db.rpc("calendar_feed_member", { p_key: key })) || null;
  }
}

function made(key: string | null): string {
  if (!key) throw new Error("no calendar key");
  return key;
}
