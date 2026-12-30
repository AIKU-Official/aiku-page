import "server-only";

import { AccessRepository } from "@/lib/access/repository";
import { PERSON_MEMBER_SELECT } from "@/lib/members/positions";
import { PublicRepository } from "@/lib/supabase/repository";

import { mapAikuthon } from "./mappers";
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
}
