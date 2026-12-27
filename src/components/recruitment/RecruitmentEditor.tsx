"use client";

import { useState } from "react";

import { TextField } from "@/components/admin/ui";
import { FieldPair } from "@/components/edit/EditFields";
import { EditorPeek, type EditOutcome } from "@/components/edit/EditorPeek";
import { changedArgs, filledArgs } from "@/components/edit/use-edit-form";
import { runOp } from "@/lib/ops/client";
import type { Recruitment } from "@/lib/recruitment/phase";

const toForm = (round: Recruitment | null) => ({
  generation: round ? String(round.generation) : "",
  opens_on: round?.opensOn ?? "",
  closes_on: round?.closesOn ?? "",
  results_on: round?.resultsOn ?? "",
  announced_from: round?.announcedFrom ?? "",
  announced_until: round?.announcedUntil ?? "",
  apply_url: round?.applyUrl ?? "",
});

/** A recruiting round: recruitments.*. Its generation is what it is known by, so it is not changed. */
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
  const [before] = useState(() => toForm(round));
  const [form, setForm] = useState(before);
  const field = (
    key: keyof typeof form,
    label: string,
    props: { type?: string; placeholder?: string; inputMode?: "numeric" | "url" } = {},
  ) => (
    <TextField
      label={label}
      {...props}
      value={form[key]}
      onChange={(event) => setForm((now) => ({ ...now, [key]: event.target.value }))}
    />
  );

  const save = async (): Promise<EditOutcome> => {
    const { generation, ...rest } = form;
    const number = Number(generation);
    if (!Number.isInteger(number) || number < 1) return "모집할 기수를 숫자로 적어 주세요. 예: 10";
    if (!rest.opens_on || !rest.closes_on) return "지원 시작일과 마감일을 골라 주세요.";
    if (!rest.apply_url.trim()) return "지원서 링크를 적어 주세요.";
    const args = { ...rest, apply_url: rest.apply_url.trim() };
    const change = round ? changedArgs(before, args) : filledArgs(args);
    if (Object.keys(change).length) {
      const result = await runOp(round ? "recruitments.update" : "recruitments.add", {
        generation: number,
        ...change,
      });
      if (!result.ok) return result.message;
    }
    onSaved();
    return null;
  };

  return (
    <EditorPeek
      title={`모집 ${round ? "수정" : "추가"}`}
      about={round ? `${round.generation}기` : undefined}
      onSave={save}
      remove={
        round
          ? {
              question: `${round.generation}기 모집을 삭제할까요?`,
              consequence: async () => ({ text: "홈과 Contact의 모집 안내도 함께 사라집니다." }),
              run: async () => {
                const result = await runOp("recruitments.remove", { generation: round.generation });
                if (!result.ok) return result.message;
                onSaved();
                return null;
              },
            }
          : undefined
      }
      onClose={onClose}
    >
      {round ? null : field("generation", "기수", { inputMode: "numeric", placeholder: "예: 10" })}
      <FieldPair>
        {field("opens_on", "지원 시작일", { type: "date" })}
        {field("closes_on", "지원 마감일", { type: "date" })}
      </FieldPair>
      {/* After the close the card counts down to this day; left empty it only thanks. */}
      {field("results_on", "합격자 발표일 (선택)", { type: "date" })}
      <FieldPair>
        {field("announced_from", "안내 시작일 (선택)", { type: "date" })}
        {field("announced_until", "안내 종료일 (선택)", { type: "date" })}
      </FieldPair>
      {field("apply_url", "지원서 링크", { inputMode: "url", placeholder: "https://forms.gle/…" })}
    </EditorPeek>
  );
}
