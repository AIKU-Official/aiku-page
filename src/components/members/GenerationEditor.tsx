"use client";

import { useState } from "react";

import { FieldPair } from "@/components/edit/EditFields";
import { EditorPeek } from "@/components/edit/EditorPeek";
import { useRosterOperations } from "@/components/edit/use-roster-operations";
import { SelectField } from "@/components/ui/fields";
import { needsPin, ROSTER_GRADE_LABELS, ROSTER_GRADES } from "@/lib/members/grades";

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
  const [to, setTo] = useState({ grade: "senior", pinned: needsPin("senior", generation, newest) });
  const { save } = useRosterOperations(onSaved);

  return (
    <EditorPeek
      title="등급 일괄 변경"
      about={`${generation}기`}
      onSave={async () =>
        from === to.grade
          ? "변경할 등급이 현재 등급과 같습니다."
          : save([
              {
                name: "members.update",
                args: {
                  generation,
                  ...(from ? { grade: from } : { include_ob: true }),
                  set_grade: to.grade,
                  set_grade_pinned: to.pinned,
                },
              },
            ])
      }
      onClose={onClose}
    >
      <FieldPair stack>
        <SelectField
          label="현재 등급"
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
          label="변경할 등급"
          {...to}
          generation={generation}
          newest={newest}
          onChange={setTo}
        />
      </FieldPair>
    </EditorPeek>
  );
}
