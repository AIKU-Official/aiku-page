"use client";

import { EditFields, FieldPair } from "@/components/edit/EditFields";
import { EditorPeek, type EditOutcome } from "@/components/edit/EditorPeek";
import { NOT_READ, useEditForm } from "@/components/edit/use-edit-form";
import { useOperations } from "@/components/edit/use-operations";
import { SelectField } from "@/components/ui/fields";
import {
  type Answers,
  answersOf,
  APPLICATION_QUESTIONS,
  applicationProblem,
  applyStep,
  QUESTION_NAMES,
  type StoredApplication,
  withdrawStep,
} from "@/lib/aikuthons/juniorthon";
import type { Reveal } from "@/lib/aikuthons/reveal";

/**
 * A 주니어's own application to a JUNIORTHON: the four questions, new or as they answered
 * them, saved with aikuthons.apply and taken back with its withdraw. The answers make the
 * teams even and are seen only by those who keep the page.
 */
export function ApplicationEditor({
  event,
  mine,
  teamsReveal,
  onSaved,
  onClose,
}: {
  event: { id: string; name: string };
  /** What they answered before; null for a new application. */
  mine: StoredApplication | null;
  /** When the teams become public. */
  teamsReveal: Reveal;
  /** Says what the application now is (null when taken back). */
  onSaved: (application: StoredApplication | null) => void;
  onClose: () => void;
}) {
  // Known before it opens: the button read it to say whether they applied.
  const { form, set, problem } = useEditForm<Answers>(answersOf(mine), async () => ({
    ok: true,
    message: "",
    data: answersOf(mine),
  }));
  const { save, removal } = useOperations((results) => {
    const answer = results.at(-1) as { application?: StoredApplication | null } | undefined;
    onSaved(answer?.application ?? null);
  });

  const submit = async (): Promise<EditOutcome> => {
    if (!form) return NOT_READ;
    return applicationProblem(form) ?? save([applyStep(event.id, form)]);
  };

  return (
    <EditorPeek
      title="JUNIORTHON 참가 신청"
      about={event.name}
      words={{ save: mine ? "수정" : "신청", remove: "신청 취소" }}
      onSave={submit}
      remove={
        mine
          ? removal({
              question: `${event.name} 참가 신청을 취소하시겠습니까?`,
              action: "신청 취소",
              step: withdrawStep(event.id),
              consequence: () => "신청 기간 중에는 다시 신청할 수 있습니다.",
            })
          : undefined
      }
      onClose={onClose}
    >
      <EditFields form={form} problem={problem}>
        {(now) => (
          <>
            <p className="text-small text-muted">
              답변은 팀별 실력을 균등하게 구성하는 데에만 사용되며 공개되지 않습니다.
              {teamsReveal === "contest_day" ? " 팀은 대회 당일 공개됩니다." : null}
            </p>
            <FieldPair>
              {QUESTION_NAMES.map((question) => (
                <SelectField
                  key={question}
                  label={APPLICATION_QUESTIONS[question].label}
                  value={now[question]}
                  required
                  onChange={(change) => set({ [question]: change.target.value })}
                >
                  <option value="" disabled>
                    선택
                  </option>
                  {APPLICATION_QUESTIONS[question].choices.map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </SelectField>
              ))}
            </FieldPair>
          </>
        )}
      </EditFields>
    </EditorPeek>
  );
}
