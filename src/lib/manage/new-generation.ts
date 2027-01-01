import { ACCESS_NAMES, type AccessLevel } from "@/lib/access/rights";
import { formatDay } from "@/lib/time/days";

/** generations.add's plan. */
export type NewGenerationPlan = {
  /** Whose grade changes on season_start_day, by the seasons and not by this: the 주니어 of the generation before, */
  promoted_to_senior: { name: string }[];
  /** and the 시니어 of the one before that. */
  retired_to_ob: { name: string }[];
  /** and those of them who stay as 활동 OB. */
  staying_active_ob: { name: string }[];
  generation: { name: string; season_start_day: string | null; handover_day: string | null };
  /** Its rights count already, the day having come. */
  in_office: boolean;
  /** Whose rights end by this. */
  access_ended: { name: string; level: AccessLevel }[];
};

/** What adding the next generation changes besides, in words; "" when nothing. */
export function comesWithGeneration(plan: NewGenerationPlan, today: string): string {
  const {
    promoted_to_senior: promoted,
    retired_to_ob: retired,
    staying_active_ob: staying,
    generation,
  } = plan;
  const start = generation.season_start_day;
  const grades = [
    promoted.length ? `${promoted.length}명이 시니어가 됩니다.` : "",
    staying.length
      ? `${staying.length}명이 활동 OB가 됩니다: ${staying.map((row) => row.name).join(", ")}.`
      : "",
    retired.length
      ? `${retired.length}명이 OB가 됩니다: ${retired.map((row) => row.name).join(", ")}.`
      : "",
  ].filter(Boolean);
  return [
    grades.length && start && start > today ? `시즌 시작일인 ${formatDay(start)}에` : "",
    ...grades,
    plan.access_ended.length
      ? `${plan.access_ended
          .map((row) => `${row.name}(${ACCESS_NAMES[row.level]})`)
          .join(", ")}님의 권한이 종료됩니다.`
      : "",
    !plan.in_office && generation.handover_day
      ? `권한 전환일인 ${formatDay(generation.handover_day)}부터 ${generation.name}에 배정된 권한만 적용됩니다.`
      : "",
  ]
    .filter(Boolean)
    .join(" ");
}
