"use client";

import { Checkbox, SelectField } from "@/components/admin/ui";
import { needsPin, ROSTER_GRADES, ROSTER_GRADE_LABELS } from "@/lib/members/roster-edits";

/**
 * A grade, and for one the OB rule would take away whether it is pinned: chosen
 * for someone two or more generations back, it is pinned to begin with.
 */
export function GradeFields({
  label = "등급",
  grade,
  pinned,
  generation,
  newest,
  onChange,
}: {
  label?: string;
  grade: string;
  pinned: boolean;
  /** The generation joined in and the newest one, which the rule compares. */
  generation: number;
  newest: number;
  onChange: (change: { grade: string; pinned: boolean }) => void;
}) {
  return (
    <div className="grid content-start gap-2.5">
      <SelectField
        label={label}
        value={grade}
        onChange={(event) =>
          onChange({
            grade: event.target.value,
            pinned: needsPin(event.target.value, generation, newest),
          })
        }
      >
        {ROSTER_GRADES.map((value) => (
          <option key={value} value={value}>
            {ROSTER_GRADE_LABELS[value]}
          </option>
        ))}
      </SelectField>
      {pinned || needsPin(grade, generation, newest) ? (
        <label className="flex cursor-pointer items-center gap-2 text-small text-body">
          <Checkbox
            checked={pinned}
            onChange={(event) => onChange({ grade, pinned: event.target.checked })}
          />
          등급 고정 (OB로 자동 전환하지 않음)
        </label>
      ) : null}
    </div>
  );
}
