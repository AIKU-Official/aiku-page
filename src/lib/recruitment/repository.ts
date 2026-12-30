import "server-only";

import { PublicRepository } from "@/lib/supabase/repository";
import { unwrap } from "@/lib/supabase/unwrap";
import { todayInKorea } from "@/lib/time/days";

import type { RecruitmentNotice } from "./phase";
import { RECRUITMENT_SELECT, toRecruitment } from "./row";

/** The recruiting rounds, as anyone may read them. */
export class RecruitmentRepository extends PublicRepository {
  /**
   * The round to announce: the earliest one whose announcement is not over yet by Korean
   * date, or null. The page works out in the browser where the round stands at this
   * moment, so it changes on time between rebuilds.
   */
  async announced(): Promise<RecruitmentNotice> {
    const checkedAt = Date.now();
    const row = unwrap(
      await this.db
        .from("recruitments")
        .select(RECRUITMENT_SELECT)
        .gte("announced_until", todayInKorea(checkedAt))
        .order("announced_from")
        .limit(1)
        .maybeSingle(),
    );
    return { round: row ? toRecruitment(row) : null, checkedAt };
  }
}
