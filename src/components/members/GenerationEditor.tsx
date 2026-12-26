"use client";

import { useState } from "react";

import { SelectField } from "@/components/admin/ui";
import { FieldPair } from "@/components/edit/EditFields";
import { EditorPeek, type EditOutcome } from "@/components/edit/EditorPeek";
import { forgetRoster } from "@/components/edit/PeopleInput";
import { ROSTER_GRADES, ROSTER_GRADE_LABELS } from "@/lib/members/roster-edits";
import { runOp } from "@/lib/ops/client";

import { GradeFields } from "./GradeFields";

/** The grade of everyone in a generation, or of those with one grade in it, at once: members.update. */
export function GenerationEditor({
  generation,
  newest,
  onSaved,
  onClose,
}: {
  generation: number;
  newest: number;
  onSaved: () => void;
  onClose: () => void;
}) {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState({ grade: "senior", pinned: newest - generation >= 2 });

  const save = async (): Promise<EditOutcome> => {
    if (from === to.grade) return "바꿀 등급이 지금 등급과 같습니다.";
    const result = await runOp("members.update", {
      generation,
      ...(from ? { grade: from } : { include_ob: true }),
      set_grade: to.grade,
      set_grade_pinned: to.pinned,
    });
    if (!result.ok) return result.message;
    forgetRoster();
    onSaved();
    return null;
  };

  return (
    <EditorPeek
      title="등급 한 번에 바꾸기"
      about={`${generation}기`}
      onSave={save}
      onClose={onClose}
    >
      <FieldPair stack>
        <SelectField
          label="지금 등급"
          value={from}
          onChange={(event) => setFrom(event.target.value)}
        >
          <option value="">전원</option>
          {ROSTER_GRADES.map((value) => (
            <option key={value} value={value}>
              {ROSTER_GRADE_LABELS[value]}
            </option>
          ))}
        </SelectField>
        <GradeFields
          label="바꿀 등급"
          {...to}
          generation={generation}
          newest={newest}
          onChange={setTo}
        />
      </FieldPair>
    </EditorPeek>
  );
}
