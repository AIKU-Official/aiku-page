import clsx from "clsx";

import { dayIndex, holidaysOf } from "@/lib/studio/dashboard-calendar";
import type { TimelineDay } from "@/lib/studio/timeline";
import type { StudioEvent } from "@/lib/studio/types";
import { addDays } from "@/lib/time/days";

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

/**
 * The days of the calendar's grid, first the ones behind the lanes, then the
 * header over them. The grid's first column is the lane names' and its first row
 * the header's, so a day stands in column `index + 2` and a lane in row
 * `index + 2`.
 */
export function TimelineDays({
  days,
  events,
  today,
  lanes,
}: {
  days: TimelineDay[];
  /** The calendar's entries, for the public holidays among them. */
  events: StudioEvent[];
  today: string;
  /** How many lanes there are. */
  lanes: number;
}) {
  const at = dayIndex(days, today);
  // Grid line where the past ends: today's column, or past the last day if all are past.
  const pastEnd = at >= 0 ? at + 2 : today > days.at(-1)!.iso ? days.length + 2 : 2;
  // The rows with a rule under them: every lane but the last.
  const rules = Array.from({ length: lanes - 1 }, (_, lane) => lane + 2);
  const holidays = holidaysOf(events);

  return (
    <>
      {/* Under the lanes, in greys only so the programs' colours stay the
              only colour: past days washed darker, a rule at each week,
              a hairline under each lane, and today as a thin dark line. */}
      {days.map((day, i) => (
        <div
          key={`bg-${day.iso}`}
          aria-hidden="true"
          className={clsx(
            // Rules a step darker over the past wash, so they stay one with it.
            day.weekday === 1 &&
              (day.iso < today ? "border-l border-past-line" : "border-l border-soft-line"),
            // The wash fades out over the last day before today rather than stopping at a line.
            day.iso < addDays(today, -1) && "bg-past",
            day.iso === addDays(today, -1) && "bg-linear-to-r from-past to-transparent",
          )}
          style={{ gridRow: `2 / ${lanes + 2}`, gridColumn: i + 2 }}
        />
      ))}
      {rules.map((row) => (
        <div
          key={`rule-${row}`}
          aria-hidden="true"
          className="border-b border-soft-line"
          style={{ gridRow: row, gridColumn: `1 / ${days.length + 2}` }}
        />
      ))}
      {/* Over the past wash the lane hairlines are a step darker, fading
              back to the light rule over the day before today as the wash does. */}
      {pastEnd > 2
        ? rules.flatMap((row) => [
            pastEnd > 3 ? (
              <div
                key={`past-rule-${row}`}
                aria-hidden="true"
                className="h-px self-end bg-past-line"
                style={{ gridRow: row, gridColumn: `2 / ${pastEnd - 1}` }}
              />
            ) : null,
            <div
              key={`past-fade-${row}`}
              aria-hidden="true"
              className="h-px self-end bg-linear-to-r from-past-line to-transparent"
              style={{ gridRow: row, gridColumn: pastEnd - 1 }}
            />,
          ])
        : null}
      {at >= 0 ? (
        <div
          aria-hidden="true"
          className="pointer-events-none z-1 flex justify-center"
          style={{ gridRow: `2 / ${lanes + 2}`, gridColumn: at + 2 }}
        >
          <div className="w-px bg-ink/45" />
        </div>
      ) : null}

      {/* Day header: the month on its first day, weekday, date. Sundays and
              holidays in the site's red, Saturdays in its deep sky, both soft;
              past days a step fainter. */}
      {days.map((day, i) => {
        const tone =
          day.weekday === 0 || holidays.has(day.iso)
            ? "text-danger"
            : day.weekday === 6
              ? "text-sky-800"
              : null;
        const past = day.iso < today;
        return (
          <div
            key={`day-${day.iso}`}
            className="grid justify-items-center gap-0.5 border-b border-line pt-3 pb-2.5 text-[0.6875rem] tabular-nums"
            style={{ gridRow: 1, gridColumn: i + 2 }}
          >
            <span className="h-3.5 font-semibold text-body">
              {day.monthStart || i === 0 ? `${Number(day.iso.slice(5, 7))}월` : ""}
            </span>
            <span className={clsx(tone ?? "text-muted", past ? "opacity-45" : "opacity-75")}>
              {WEEKDAYS[day.weekday]}
            </span>
            <span
              className={clsx(
                "inline-flex size-6 items-center justify-center rounded-full text-small font-semibold",
                day.iso === today
                  ? "bg-ink text-surface"
                  : clsx(
                      tone ?? (past ? "text-muted" : "text-ink"),
                      tone && (past ? "opacity-50" : "opacity-85"),
                    ),
              )}
            >
              {day.day}
            </span>
          </div>
        );
      })}
    </>
  );
}
