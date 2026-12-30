"use client";

import { useState } from "react";

import { SelectField, TextField } from "@/components/admin/ui";
import { FieldPair } from "@/components/edit/EditFields";
import { EditorPeek, type EditOutcome } from "@/components/edit/EditorPeek";
import { forgetRoster } from "@/components/edit/PeopleInput";
import { filledArgs } from "@/components/edit/use-edit-form";
import { KeywordInput } from "@/components/ui/KeywordInput";
import { formatDay } from "@/lib/activity/calendar";
import { ACCESS_NAMES, type AccessLevel } from "@/lib/members/access";
import { ROSTER_GRADES, ROSTER_GRADE_LABELS } from "@/lib/members/roster-edits";
import { runOp } from "@/lib/ops/client";
import { draftKeywords, keywordDraft } from "@/lib/ui/keywords";

const NAMES = { max: 100, length: 30 };

/** What adding the next generation changes, from generations.add's dry run. */
const consequenceOf = (plan: {
  retired_to_ob: { name: string }[];
  generation: { name: string; starts_on: string | null };
  /** Its rights count already, the day having come. */
  in_office: boolean;
  /** Whose rights end by this. */
  access_ended: { name: string; level: AccessLevel }[];
}) =>
  [
    plan.retired_to_ob.length
      ? `${plan.retired_to_ob.length}명이 OB가 됩니다: ${plan.retired_to_ob.map((row) => row.name).join(", ")}.`
      : "",
    plan.access_ended.length
      ? `${plan.access_ended
          .map((row) => `${row.name}(${ACCESS_NAMES[row.level]})`)
          .join(", ")}님의 권한이 종료됩니다.`
      : "",
    !plan.in_office && plan.generation.starts_on
      ? `권한은 권한 전환일인 ${formatDay(plan.generation.starts_on)}에 ${plan.generation.name}에 배정된 권한으로 전환됩니다.`
      : "",
  ]
    .filter(Boolean)
    .join(" ");

/**
 * People who join, all of one generation at once: members.add. The next generation
 * can be chosen too and is made first (generations.add), its consequences said as
 * soon as it is chosen; without names only the generation is made.
 */
export function NewMembersEditor({
  newest,
  generations,
  onSaved,
  onClose,
}: {
  newest: number;
  /** The numbers of those there are, newest first. */
  generations: number[];
  onSaved: () => void;
  onClose: () => void;
}) {
  const next = newest + 1;
  const [names, setNames] = useState(() => keywordDraft([]));
  const [generation, setGeneration] = useState(newest);
  const [grade, setGrade] = useState("junior");
  const [department, setDepartment] = useState("");
  const [note, setNote] = useState("");
  // Made by an earlier try whose members were then refused.
  const [made, setMade] = useState(false);
  const fresh = generation === next && !made;

  const choose = async (number: number) => {
    setGeneration(number);
    setNote("");
    if (number !== next || made) return;
    const plan = await runOp<Parameters<typeof consequenceOf>[0]>("generations.add", {
      number,
      dry_run: true,
    });
    setNote(plan.ok ? consequenceOf(plan.data) : plan.message);
  };

  const save = async (): Promise<EditOutcome> => {
    const list = draftKeywords(names, NAMES);
    if (!list.length && !fresh) return "추가할 학회원의 이름을 입력해 주세요.";
    if (fresh) {
      const result = await runOp("generations.add", { number: generation });
      if (!result.ok) return result.message;
      setMade(true);
      onSaved();
    }
    if (list.length) {
      const result = await runOp("members.add", {
        names: list,
        generation,
        grade,
        ...filledArgs({ department: department.trim() }),
      });
      if (!result.ok) return result.message;
      forgetRoster();
      onSaved();
    }
    return null;
  };

  return (
    <EditorPeek title="학회원 추가" onSave={save} onClose={onClose}>
      <div className="grid gap-2.5">
        <FieldPair>
          <SelectField
            label="가입 기수"
            value={generation}
            onChange={(event) => void choose(Number(event.target.value))}
          >
            <option value={next}>{made ? `${next}기` : `${next}기 (새 기수)`}</option>
            {generations.map((number) => (
              <option key={number} value={number}>
                {number}기
              </option>
            ))}
          </SelectField>
          <SelectField
            label="등급"
            value={grade}
            onChange={(event) => setGrade(event.target.value)}
          >
            {ROSTER_GRADES.map((value) => (
              <option key={value} value={value}>
                {ROSTER_GRADE_LABELS[value]}
              </option>
            ))}
          </SelectField>
        </FieldPair>
        {fresh && note ? <p className="text-small text-muted">{note}</p> : null}
      </div>
      <KeywordInput
        label={fresh ? "이름 (선택)" : "이름"}
        value={names}
        limits={NAMES}
        placeholder="쉼표나 Enter로 여러 명"
        onChange={setNames}
      />
      <TextField
        label="학과 (선택)"
        value={department}
        placeholder="일괄 적용할 학과"
        onChange={(event) => setDepartment(event.target.value)}
      />
    </EditorPeek>
  );
}
