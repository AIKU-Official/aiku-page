import type { Tables } from "@/lib/supabase/database.types";

import type { Recruitment } from "./phase";

/** A row of `recruitments` as the pages show it. */
export const RECRUITMENT_SELECT =
  "generation_number, announced_from, opens_on, closes_on, results_on, announced_until, apply_url";

export const toRecruitment = (
  row: Pick<
    Tables<"recruitments">,
    | "generation_number"
    | "announced_from"
    | "opens_on"
    | "closes_on"
    | "results_on"
    | "announced_until"
    | "apply_url"
  >,
): Recruitment => ({
  generation: row.generation_number,
  announcedFrom: row.announced_from,
  opensOn: row.opens_on,
  closesOn: row.closes_on,
  announcedUntil: row.announced_until,
  resultsOn: row.results_on,
  applyUrl: row.apply_url,
});
