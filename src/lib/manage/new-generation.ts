import { ACCESS_NAMES, type AccessLevel } from "@/lib/access/rights";
import { formatDay } from "@/lib/time/days";

/** generations.add's plan. */
export type NewGenerationPlan = {
  /** The 주니어 of the generation before; not in the answer of a database without that rule. */
  promoted_to_senior?: { name: string }[];
  retired_to_ob: { name: string }[];
  generation: { name: string; handover_day: string | null };
  /** Its rights count already, the day having come. */
  in_office: boolean;
  /** Whose rights end by this. */
  access_ended: { name: string; level: AccessLevel }[];
};

/** What adding the next generation changes besides, in words; "" when nothing. */
export const comesWithGeneration = (plan: NewGenerationPlan): string =>
  [
    plan.promoted_to_senior?.length ? `${plan.promoted_to_senior.length}명이 시니어가 됩니다.` : "",
    plan.retired_to_ob.length
      ? `${plan.retired_to_ob.length}명이 OB가 됩니다: ${plan.retired_to_ob.map((row) => row.name).join(", ")}.`
      : "",
    plan.access_ended.length
      ? `${plan.access_ended
          .map((row) => `${row.name}(${ACCESS_NAMES[row.level]})`)
          .join(", ")}님의 권한이 종료됩니다.`
      : "",
    !plan.in_office && plan.generation.handover_day
      ? `권한 전환일인 ${formatDay(plan.generation.handover_day)}부터 ${plan.generation.name}에 배정된 권한만 적용됩니다.`
      : "",
  ]
    .filter(Boolean)
    .join(" ");
