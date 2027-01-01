import "server-only";

import { AccessRepository } from "@/lib/access/repository";
import { PERSON_MEMBER_SELECT } from "@/lib/members/positions";
import { PublicRepository } from "@/lib/supabase/repository";

import { type AikuthonTask, mapAikuthon } from "./mappers";
import type { AikuthonNotice } from "./schedule";
import type { Aikuthon } from "./types";

/**
 * What anyone may read of an AIKUTHON: every column but its task, which comes apart, and
 * only once revealed (revealed_aikuthon_tasks); its tags likewise come only once revealed,
 * and a JUNIORTHON's teams once they are.
 */
const AIKUTHON_SELECT =
  `id, edition, kind, format, name, starts_on, date_precision, ends_on, venue, mode, overnight, team_size_min, team_size_max, platform, announced_from, apply_opens_on, apply_closes_on, apply_url, announced_until, task_revealed_at, aikuthon_tags(sort_order, tags(name)), aikuthon_partners(name, role, sort_order), aikuthon_tracks(name, sort_order), aikuthon_awards(rank, prize, team_name, sort_order, aikuthon_award_members(name, sort_order, ${PERSON_MEMBER_SELECT})), aikuthon_organizers(name, sort_order, ${PERSON_MEMBER_SELECT}), aikuthon_teams(number, aikuthon_team_members(name, sort_order, ${PERSON_MEMBER_SELECT}))` as const;

/** Every AIKUTHON, as anyone may read it. */
export class AikuthonRepository extends PublicRepository {
  /** Every one, with its awards and organizers, newest first; and when it was looked up. */
  async archive(): Promise<AikuthonNotice> {
    const checkedAt = Date.now();
    return { events: await this.newest(), checkedAt };
  }

  /**
   * The newest few AIKUTHONs, of which the browser announces the one whose announcement
   * holds the moment (schedule.ts): a few contests a year, so it is always among them.
   */
  async notice(): Promise<AikuthonNotice> {
    const checkedAt = Date.now();
    return { events: await this.newest(NOTICE_CANDIDATES), checkedAt };
  }

  /** Newest first, all of them or the first `limit`, each with its task once revealed. */
  private async newest(limit?: number): Promise<Aikuthon[]> {
    const query = this.db
      .from("aikuthons")
      .select(AIKUTHON_SELECT)
      .order("starts_on", { ascending: false });
    const [rows, tasks, roots] = await Promise.all([
      limit === undefined ? query : query.limit(limit),
      this.db.rpc("revealed_aikuthon_tasks"),
      new AccessRepository().roots(),
    ]);
    const revealed = new Map<string, AikuthonTask>(
      this.rows(tasks).map((task) => [task.aikuthon_id, task]),
    );
    return this.rows(rows).map((row) => mapAikuthon(row, revealed.get(row.id) ?? null, roots));
  }
}

/** How many of the newest contests may be the one announced. */
export const NOTICE_CANDIDATES = 4;
