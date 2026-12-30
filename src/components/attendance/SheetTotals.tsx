import clsx from "clsx";

import { ATTENDANCE_LABELS, ATTENDANCE_TONES } from "@/lib/activity/calendar";
import { countOf, type Marks, STATUSES } from "@/lib/attendance/sheet";

/** "출석 35명"; before the day, when nobody is present yet, "인정결석과 인정 지각 2명". */
export const sheetSummary = (marks: Marks, ahead: boolean) =>
  ahead
    ? `인정결석과 인정 지각 ${Object.keys(marks).length - countOf(marks, null)}명`
    : `출석 ${countOf(marks, "present")}명`;

/** "출석 35 / 38" ("참석 예정" before the day), then only the statuses somebody has. */
export function SheetTotals({ marks, ahead }: { marks: Marks; ahead: boolean }) {
  const unmarked = countOf(marks, null);
  return (
    <p
      aria-live="polite"
      className="flex flex-wrap items-center gap-x-4 gap-y-1 text-small font-medium text-body tabular-nums"
    >
      {ahead ? (
        <span className="inline-flex items-center gap-1.5">
          참석 예정 <span className="font-semibold text-ink">{unmarked}</span>
          <span className="text-muted">/ {Object.keys(marks).length}</span>
        </span>
      ) : null}
      {STATUSES.map((status) => {
        const count = countOf(marks, status);
        if (!count && (ahead || status !== "present")) return null;
        return (
          <span key={status} className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className={clsx("size-2.5 rounded-[3px]", ATTENDANCE_TONES[status])}
            />
            {ATTENDANCE_LABELS[status]}
            <span className="font-semibold text-ink">{count}</span>
            {status === "present" ? (
              <span className="text-muted">/ {Object.keys(marks).length}</span>
            ) : null}
          </span>
        );
      })}
      {unmarked && !ahead ? <span className="text-muted">미기록 {unmarked}</span> : null}
    </p>
  );
}
