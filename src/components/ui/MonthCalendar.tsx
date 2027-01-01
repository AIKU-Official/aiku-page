import clsx from "clsx";
import type { ReactNode } from "react";

import { formatDay } from "@/lib/time/days";
import { addMonths, monthLabel, monthOf, monthWeeks, weekdayOf } from "@/lib/time/month";

import { StepButton } from "./StepButton";

const WEEKDAYS = ["월", "화", "수", "목", "금", "토", "일"];

/**
 * One month to choose a day in, with what stands on each day under its number. Sundays and
 * the days off are in the site's red and Saturdays in its deep sky, as on the Dashboard.
 */
export function MonthCalendar({
  month,
  onMonth,
  min,
  max,
  selected,
  daysOff,
  describe,
  onPick,
  children,
}: {
  /** "2027-01". */
  month: string;
  onMonth: (month: string) => void;
  /** The first and the last day that can be chosen. */
  min: string;
  max: string;
  selected: string | null;
  /** The name of each day off. */
  daysOff: ReadonlyMap<string, string>;
  /** What stands on a day, for a screen reader and on hover. */
  describe: (day: string) => string;
  onPick: (day: string) => void;
  /** Draws what stands on a day. */
  children: (day: string) => ReactNode;
}) {
  return (
    <div className="min-w-0">
      {/* Looking at another month changes nothing (EditorPeek). */}
      <div data-looks className="flex items-center justify-between">
        <StepButton
          to="previous"
          label="이전 달"
          disabled={month <= monthOf(min)}
          onClick={() => onMonth(addMonths(month, -1))}
        />
        <span aria-live="polite" className="font-semibold text-ink tabular-nums">
          {monthLabel(month)}
        </span>
        <StepButton
          to="next"
          label="다음 달"
          disabled={month >= monthOf(max)}
          onClick={() => onMonth(addMonths(month, 1))}
        />
      </div>
      <div
        aria-hidden="true"
        className="mt-3 grid grid-cols-7 border-b border-line pb-2 text-center text-label text-muted"
      >
        {WEEKDAYS.map((weekday) => (
          <span key={weekday}>{weekday}</span>
        ))}
      </div>
      {monthWeeks(month).map((week, at) => (
        <div key={at} className="grid grid-cols-7 border-b border-soft-line">
          {week.map((day, weekday) => {
            if (!day) return <span key={weekday} />;
            const off = daysOff.get(day);
            const says = [off, describe(day)].filter(Boolean).join(", ");
            return (
              <button
                key={day}
                type="button"
                disabled={day < min || day > max}
                aria-pressed={day === selected}
                aria-label={[formatDay(day), says].filter(Boolean).join(", ")}
                title={says || undefined}
                onClick={() => onPick(day)}
                className={clsx(
                  "my-0.5 flex h-16 min-w-0 cursor-pointer flex-col items-center gap-1 rounded-control pt-2 transition-colors disabled:cursor-default disabled:opacity-35",
                  day === selected
                    ? "bg-surface-soft inset-ring inset-ring-line-strong"
                    : "enabled:hover:bg-ink/5",
                )}
              >
                <span
                  className={clsx(
                    "text-small leading-none font-semibold tabular-nums",
                    off || weekdayOf(day) === 0
                      ? "text-danger"
                      : weekdayOf(day) === 6
                        ? "text-sky-800"
                        : "text-ink",
                  )}
                >
                  {Number(day.slice(8))}
                </span>
                {children(day)}
                {off ? (
                  <span className="max-w-full truncate px-1 text-[0.6875rem] leading-none text-danger max-sm:hidden">
                    {off}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}
