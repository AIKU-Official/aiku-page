import clsx from "clsx";
import type { ReactNode } from "react";

import { formatDay, WEEKDAY_NAMES } from "@/lib/time/days";
import { addMonths, monthLabel, monthOf, monthDays, weekdayOf } from "@/lib/time/month";

import { StepButton } from "./StepButton";

/** From Monday on, as the month is drawn. */
const WEEKDAYS = [...WEEKDAY_NAMES.slice(1), WEEKDAY_NAMES[0]];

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
      <div className="mt-4 overflow-hidden rounded-card border border-line">
        <div
          aria-hidden="true"
          className="grid grid-cols-7 border-b border-line bg-surface-soft py-2 text-center text-label text-muted"
        >
          {WEEKDAYS.map((weekday) => (
            <span key={weekday}>{weekday}</span>
          ))}
        </div>
        {/* Square days, with the lines between them showing through the gaps. */}
        <div className="grid grid-cols-7 gap-px bg-soft-line">
          {monthDays(month).map((day) => {
            if (monthOf(day) !== month)
              return (
                <span
                  key={day}
                  aria-hidden="true"
                  className="flex aspect-square justify-center bg-surface pt-1.5 max-sm:pt-1"
                >
                  <span className="flex h-7 items-center text-small leading-none text-muted tabular-nums opacity-35 max-sm:h-6">
                    {Number(day.slice(8))}
                  </span>
                </span>
              );
            const off = daysOff.get(day);
            const says = [off, describe(day)].filter(Boolean).join(", ");
            const chosen = day === selected;
            return (
              <button
                key={day}
                type="button"
                disabled={day < min || day > max}
                aria-pressed={chosen}
                aria-label={[formatDay(day), says].filter(Boolean).join(", ")}
                title={says || undefined}
                onClick={() => onPick(day)}
                className="group flex aspect-square min-w-0 cursor-pointer flex-col items-center gap-1 bg-surface pt-1.5 -outline-offset-2 transition-colors enabled:hover:bg-surface-soft disabled:cursor-default max-sm:gap-0.5 max-sm:pt-1"
              >
                <span
                  className={clsx(
                    "flex size-7 shrink-0 items-center justify-center rounded-full text-small leading-none font-semibold tabular-nums transition-colors group-disabled:opacity-35 max-sm:size-6",
                    chosen
                      ? "bg-ink text-surface"
                      : off || weekdayOf(day) === 0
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
      </div>
    </div>
  );
}
