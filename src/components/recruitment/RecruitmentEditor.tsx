"use client";

import { useState } from "react";

import { FieldPair, textFields } from "@/components/edit/EditFields";
import { EditorPeek, type EditOutcome } from "@/components/edit/EditorPeek";
import { useRosterOperations } from "@/components/edit/use-roster-operations";
import { RECRUITING_DAYS } from "@/lib/recruitment/official-days";
import type { Recruitment } from "@/lib/recruitment/phase";
import {
  goesWithRound,
  roundForm,
  roundProblem,
  type RoundRemoval,
  roundSteps,
} from "@/lib/recruitment/round-edits";

/**
 * A recruiting round: recruitments.*. Its generation is what it is known by, so it is not
 * changed. Its days decide from when the next officers have their rights, so a save may
 * change those, the editor's own too, and the database says whose before it does.
 */
export function RecruitmentEditor({
  round,
  onSaved,
  onClose,
}: {
  /** The round to change; null for a new one. */
  round: Recruitment | null;
  onSaved: () => void;
  onClose: () => void;
}) {
  const [before] = useState(() => roundForm(round));
  const [form, setForm] = useState(before);
  const { save: run, removal } = useRosterOperations(onSaved);
  const text = textFields(form, (change) => setForm((now) => ({ ...now, ...change })));

  const save = async (): Promise<EditOutcome> =>
    roundProblem(form) ?? run(roundSteps(round && before, form));

  return (
    <EditorPeek
      title={`리크루팅 ${round ? "수정" : "추가"}`}
      about={round ? `${round.generation}기` : undefined}
      onSave={save}
      remove={
        round
          ? removal<RoundRemoval>({
              question: `${round.generation}기 리크루팅을 삭제하시겠습니까?`,
              step: { name: "recruitments.remove", args: { generation: round.generation } },
              consequence: goesWithRound,
            })
          : undefined
      }
      onClose={onClose}
    >
      {round ? null : text("generation", "기수", { inputMode: "numeric", placeholder: "예: 10" })}
      <FieldPair>
        {text("recruiting_start_day", RECRUITING_DAYS.recruiting_start_day, { type: "date" })}
        {text("recruiting_close_day", RECRUITING_DAYS.recruiting_close_day, { type: "date" })}
      </FieldPair>
      {/* After the close the card counts down to this day; left empty it only thanks. */}
      {text("recruiting_final_day", `${RECRUITING_DAYS.recruiting_final_day} (선택)`, {
        type: "date",
      })}
      <FieldPair>
        {text("announced_from", "안내 시작일 (선택)", { type: "date" })}
        {text("announced_until", "안내 종료일 (선택)", { type: "date" })}
      </FieldPair>
      {text("apply_url", "지원서 링크", { inputMode: "url", placeholder: "https://forms.gle/…" })}
    </EditorPeek>
  );
}
