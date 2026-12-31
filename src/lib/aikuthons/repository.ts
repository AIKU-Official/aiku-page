import "server-only";

import { AccessRepository } from "@/lib/access/repository";
import { PERSON_MEMBER_SELECT } from "@/lib/members/positions";
import { PublicRepository } from "@/lib/supabase/repository";
import { unwrap } from "@/lib/supabase/unwrap";

import { mapAikuthon } from "./mappers";
import type { AikuthonNotice } from "./schedule";
import type { Aikuthon } from "./types";

const AIKUTHON_SELECT =
  `*, aikuthon_tags(sort_order, tags(name)), aikuthon_partners(name, role, sort_order), aikuthon_tracks(name, sort_order), aikuthon_awards(rank, prize, team_name, sort_order, aikuthon_award_members(name, sort_order, ${PERSON_MEMBER_SELECT})), aikuthon_organizers(name, sort_order, ${PERSON_MEMBER_SELECT})` as const;

/** Every AIKUTHON, as anyone may read it. */
export class AikuthonRepository extends PublicRepository {
  /** With their awards and organizers, newest first. */
  async all(): Promise<Aikuthon[]> {
    const [rows, roots] = await Promise.all([
      this.db.from("aikuthons").select(AIKUTHON_SELECT).order("starts_on", { ascending: false }),
      new AccessRepository().roots(),
    ]);
    return this.rows(rows).map((row) => mapAikuthon(row, roots));
  }

  /**
   * One AIKUTHON by the last part of its page's address (aikuthonPath): its edition number,
   * or its row id when it has none. Null when there is no such one.
   */
  async find(slug: string): Promise<Aikuthon | null> {
    const query = this.db.from("aikuthons").select(AIKUTHON_SELECT);
    const found = /^[1-9][0-9]{0,3}$/.test(slug)
      ? query.eq("edition", Number(slug))
      : /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(slug)
        ? query.eq("id", slug).is("edition", null)
        : null;
    if (!found) return null;
    const [row, roots] = await Promise.all([found.maybeSingle(), new AccessRepository().roots()]);
    const data = unwrap(row);
    return data ? mapAikuthon(data, roots) : null;
  }

  /** One AIKUTHON as its own page announces it (find), looked at now; null when there is none. */
  async findNotice(slug: string): Promise<AikuthonNotice | null> {
    const checkedAt = Date.now();
    const event = await this.find(slug);
    return event ? { events: [event], checkedAt } : null;
  }

  /**
   * The newest few AIKUTHONs, of which the browser announces the one whose announcement
   * holds the moment (schedule.ts): a few contests a year, so it is always among them.
   * Read whole, so a build against a database without the schedule's columns still works.
   */
  async notice(): Promise<AikuthonNotice> {
    const checkedAt = Date.now();
    const [rows, roots] = await Promise.all([
      this.db
        .from("aikuthons")
        .select(AIKUTHON_SELECT)
        .order("starts_on", { ascending: false })
        .limit(NOTICE_CANDIDATES),
      new AccessRepository().roots(),
    ]);
    return { events: this.rows(rows).map((row) => mapAikuthon(row, roots)), checkedAt };
  }
}

/** How many of the newest contests may be the one announced. */
export const NOTICE_CANDIDATES = 4;
