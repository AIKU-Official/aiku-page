import type { ReactNode } from "react";

import { gradeToneClassName, positionToneClassName } from "@/components/members/tones";
import { Pill } from "@/components/ui/Pill";
import { MEMBER_GRADE_LABELS, type MemberGrade } from "@/lib/types";

/**
 * A member's tags, in the site's one order: their officer title (회장 amber,
 * 부회장 silver), their grade (주니어, 시니어, OB), then their generation when
 * given. Member cards leave the generation out: their list is already grouped
 * by it. `children` stand after them, in the same row (a profile's signs).
 */
export function MemberTags({
  position,
  grade,
  generation,
  className,
  children,
}: {
  position: string;
  grade: MemberGrade;
  generation?: string;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <span className={className ?? "flex flex-wrap items-center gap-1.5"}>
      {position ? <Pill tone={positionToneClassName(position)}>{position}</Pill> : null}
      <Pill tone={gradeToneClassName[grade]}>{MEMBER_GRADE_LABELS[grade]}</Pill>
      {generation ? <Pill>{generation}</Pill> : null}
      {children}
    </span>
  );
}
