import type { Tables } from "@/lib/supabase/database.types";

import type { Recruitment } from "./phase";

/** A row of `recruitments` as the pages show it. */
export const RECRUITMENT_SELECT =
  "generation_number, announced_from, recruiting_start_day, recruiting_close_day, recruiting_final_day, announced_until, apply_url";

export const toRecruitment = (
  row: Pick<
    Tables<"recruitments">,
    | "generation_number"
    | "announced_from"
    | "recruiting_start_day"
    | "recruiting_close_day"
    | "recruiting_final_day"
    | "announced_until"
    | "apply_url"
  >,
): Recruitment => ({
  generation: row.generation_number,
  announcedFrom: row.announced_from,
  recruitingStartDay: row.recruiting_start_day,
  recruitingCloseDay: row.recruiting_close_day,
  announcedUntil: row.announced_until,
  recruitingFinalDay: row.recruiting_final_day,
  applyUrl: row.apply_url,
});
