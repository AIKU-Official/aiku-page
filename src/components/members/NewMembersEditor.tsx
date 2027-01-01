"use client";

import { useState } from "react";

import { FieldPair } from "@/components/edit/EditFields";
import { EditorPeek, type EditOutcome } from "@/components/edit/EditorPeek";
import { useRosterOperations } from "@/components/edit/use-roster-operations";
import { SelectField, TextField } from "@/components/ui/fields";
import { KeywordInput } from "@/components/ui/KeywordInput";
import { comesWithGeneration, type NewGenerationPlan } from "@/lib/manage/new-generation";
import { ROSTER_GRADE_LABELS, ROSTER_GRADES } from "@/lib/members/grades";
import { runOp } from "@/lib/ops/client";
import type { Step } from "@/lib/ops/steps";
import { todayInKorea } from "@/lib/time/days";
import { draftKeywords, keywordDraft } from "@/lib/ui/keywords";

const NAMES = { max: 100, length: 30 };

/**
 * People who join, all of one generation at once: members.add. The next generation
 * can be chosen too and is made with them (generations.add), its consequences said as
 * soon as it is chosen; without names only the generation is made.
 */
export function NewMembersEditor({
  generations,
  onSaved,
  onClose,
}: {
  /** The numbers of those there are, newest first. */
  generations: number[];
  onSaved: () => void;
  onClose: () => void;
}) {
  const newest = generations[0] ?? 0;
  const next = newest + 1;
  const [names, setNames] = useState(() => keywordDraft([]));
  const [generation, setGeneration] = useState(newest);
  const [grade, setGrade] = useState("junior");
  const [department, setDepartment] = useState("");
  const [note, setNote] = useState("");
  const fresh = generation === next;
  const { save: run } = useRosterOperations(onSaved);

  const choose = async (number: number) => {
    setGeneration(number);
    setNote("");
    if (number !== next) return;
    const plan = await runOp<NewGenerationPlan>("generations.add", { number, dry_run: true });
    setNote(plan.ok ? comesWithGeneration(plan.data, todayInKorea()) : plan.message);
  };

  const save = async (): Promise<EditOutcome> => {
    const list = draftKeywords(names, NAMES);
    if (!list.length && !fresh) return "추가할 학회원의 이름을 입력해 주세요.";
    const major = department.trim();
    const steps: Step[] = [];
    if (fresh) steps.push({ name: "generations.add", args: { number: generation } });
    if (list.length)
      steps.push({
        name: "members.add",
        args: { names: list, generation, grade, ...(major ? { department: major } : {}) },
      });
    return run(steps);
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
            <option value={next}>{`${next}기 (새 기수)`}</option>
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
