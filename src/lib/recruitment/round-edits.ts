import { type HeldPosition, positionLabel } from "@/lib/members/positions";
import { changedArgs, changeSteps, filledArgs } from "@/lib/ops/args";
import type { Step } from "@/lib/ops/steps";

import type { Recruitment } from "./phase";

// A recruiting round as its editor's form (RecruitmentEditor), checked and turned into the
// operation that saves it. Its generation is what it is known by, so it is never changed.

export const roundForm = (round: Recruitment | null) => ({
  generation: round ? String(round.generation) : "",
  recruiting_start_day: round?.recruitingStartDay ?? "",
  recruiting_close_day: round?.recruitingCloseDay ?? "",
  recruiting_final_day: round?.recruitingFinalDay ?? "",
  announced_from: round?.announcedFrom ?? "",
  announced_until: round?.announcedUntil ?? "",
  apply_url: round?.applyUrl ?? "",
});
export type RoundForm = ReturnType<typeof roundForm>;

/** Why a form cannot be saved yet, or null. */
export function roundProblem(form: RoundForm): string | null {
  const number = Number(form.generation);
  if (!Number.isInteger(number) || number < 1)
    return "리크루팅할 기수를 숫자로 입력해 주세요. 예: 10";
  if (!form.recruiting_start_day || !form.recruiting_close_day)
    return "리크루팅 시작일과 마감일을 선택해 주세요.";
  return form.apply_url.trim() ? null : "지원서 링크를 입력해 주세요.";
}

/** The round added, or what changed `before` it was saved. */
export function roundSteps(before: RoundForm | null, form: RoundForm): Step[] {
  const { generation, ...rest } = form;
  const of = { generation: Number(generation) };
  const args = { ...rest, apply_url: rest.apply_url.trim() };
  return before
    ? changeSteps("recruitments.update", of, changedArgs(before, args))
    : changeSteps("recruitments.add", of, filledArgs(args));
}

/** recruitments.remove's plan. */
export type RoundRemoval = {
  removed: { officers: (HeldPosition & { member: { name: string } })[] };
};

export function goesWithRound({ removed }: RoundRemoval): string {
  const officers = removed.officers
    .map((officer) => `${positionLabel(officer)} ${officer.member.name}`)
    .join(", ");
  return `홈과 Contact의 안내도 함께 삭제됩니다.${
    officers ? ` 지정된 직책도 해제됩니다: ${officers}.` : ""
  }`;
}
