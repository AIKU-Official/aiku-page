"use client";

import clsx from "clsx";
import { useState, type FocusEvent, type MouseEvent } from "react";

import { CursorTip, useCursorPoint } from "@/components/ui/CursorTip";
import { openYearFrom, type YearSeries } from "@/lib/news/stats";
import { useToday } from "@/lib/studio/use-today";
import { countTicks, smoothPath } from "@/lib/ui/curve";

/** A line of the chart: its tone sets the colour of its stroke, dots and key. */
export type ChartLine = YearSeries & { tone: string };

/** The lines' colours in their fixed order, told apart in either theme and by colour-blind readers (globals.css). */
export const LINE_TONES = [
  "text-series-1",
  "text-series-2",
  "text-series-3",
  "text-series-4",
  "text-series-5",
  "text-series-6",
  "text-series-7",
  "text-series-8",
];

/** A short stroke of the line's colour beside its name. */
const LineKey = ({ tone }: { tone: string }) => (
  <span
    aria-hidden="true"
    className={clsx("h-[3px] w-3.5 shrink-0 rounded-full bg-current", tone)}
  />
);

/**
 * How many a year, as smooth lines: one with its numbers on it, or several with
 * their names above. Pointing at a year, tapping it or moving to it with the
 * keyboard shows every line's number there. The way to a year still counted is dashed,
 * as more may come. Drawn in per cent of its box, so it fits any width at once.
 */
export function YearChart({
  title,
  unit,
  years,
  lines,
}: {
  title: string;
  /** What one is counted in: "편". */
  unit: string;
  years: number[];
  lines: ChartLine[];
}) {
  const { point, follow, hide } = useCursorPoint();
  const [at, setAt] = useState<number | null>(null);
  const openFrom = openYearFrom(useToday());

  const ticks = countTicks(Math.max(...lines.flatMap((line) => line.perYear)));
  const top = ticks[ticks.length - 1];
  const x = (index: number) => ((index + 0.5) / years.length) * 100;
  const y = (count: number) => 100 - (count / top) * 100;
  // The last complete year: the line is solid up to it and dashed after.
  const over = years.filter((year) => year < openFrom).length - 1;
  const last = years.length - 1;
  const single = lines.length === 1;

  const show = (event: MouseEvent, index: number) => {
    setAt(index);
    follow(event);
  };
  const leave = () => {
    setAt(null);
    hide();
  };

  return (
    <figure className="card px-6 py-5 max-sm:px-4 max-sm:py-4">
      <figcaption className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <span className="font-semibold text-ink">{title}</span>
        {single ? null : (
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-small text-body">
            {lines.map((line) => (
              <li key={line.name} className="flex items-center gap-1.5">
                <LineKey tone={line.tone} />
                {line.name}
                <span className="font-medium text-muted tabular-nums">{line.count}</span>
              </li>
            ))}
          </ul>
        )}
      </figcaption>

      <div className="mt-8 flex gap-3 max-sm:gap-2" onMouseLeave={leave}>
        <div aria-hidden="true" className="relative h-52 w-6 shrink-0 max-sm:h-40 max-sm:w-5">
          {ticks.map((tick) => (
            <span
              key={tick}
              className="absolute right-0 -translate-y-1/2 text-label font-medium text-muted tabular-nums"
              style={{ top: `${y(tick)}%` }}
            >
              {tick}
            </span>
          ))}
        </div>
        <div className="min-w-0 flex-1">
          <div className="relative h-52 max-sm:h-40">
            {ticks.map((tick) => (
              <div
                key={tick}
                className={clsx(
                  "absolute inset-x-0 border-t",
                  tick ? "border-soft-line" : "border-line",
                )}
                style={{ top: `${y(tick)}%` }}
              />
            ))}
            {at !== null ? (
              <div
                className="absolute inset-y-0 border-l border-line-strong"
                style={{ left: `${x(at)}%` }}
              />
            ) : null}
            {lines.map((line) => {
              const points = line.perYear.map((count, index) => ({ x: x(index), y: y(count) }));
              const whole = smoothPath(points);
              return (
                <div
                  key={line.name}
                  className={clsx("absolute inset-0 motion-safe:animate-fade", line.tone)}
                >
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 100 100"
                    preserveAspectRatio="none"
                    className="absolute inset-0 size-full overflow-visible"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    {single ? (
                      <path
                        d={`${whole}V100H${x(0)}Z`}
                        fill="currentColor"
                        fillOpacity={0.1}
                        stroke="none"
                      />
                    ) : null}
                    {over > 0 ? (
                      <path d={smoothPath(points, 0, over)} vectorEffect="non-scaling-stroke" />
                    ) : null}
                    {over < last ? (
                      <path
                        d={smoothPath(points, Math.max(0, over), last)}
                        vectorEffect="non-scaling-stroke"
                        strokeDasharray="5 5"
                      />
                    ) : null}
                  </svg>
                  {points.map((dot, index) => (
                    <span
                      key={years[index]}
                      className="absolute size-2.5 -translate-1/2 rounded-full border-2 border-surface bg-current"
                      style={{ left: `${dot.x}%`, top: `${dot.y}%` }}
                    >
                      {single ? (
                        <span className="absolute bottom-full left-1/2 mb-1 -translate-x-1/2 text-small font-semibold text-ink tabular-nums">
                          {line.perYear[index]}
                        </span>
                      ) : null}
                    </span>
                  ))}
                </div>
              );
            })}
            {/* Each year's whole column answers the pointer, a tap and the keyboard. */}
            <div className="absolute inset-0 flex">
              {years.map((year, index) => (
                <div
                  key={year}
                  tabIndex={0}
                  role="img"
                  aria-label={`${year}년: ${lines.map((line) => `${line.name} ${line.perYear[index]}${unit}`).join(", ")}`}
                  className="flex-1 rounded-control"
                  onMouseEnter={(event) => show(event, index)}
                  onMouseMove={(event) => show(event, index)}
                  onClick={(event) => show(event, index)}
                  onFocus={(event: FocusEvent<HTMLElement>) => {
                    if (!event.currentTarget.matches(":focus-visible")) return;
                    const box = event.currentTarget.getBoundingClientRect();
                    show(
                      { clientX: box.left + box.width / 2, clientY: box.top } as MouseEvent,
                      index,
                    );
                  }}
                  onBlur={leave}
                />
              ))}
            </div>
          </div>
          <div aria-hidden="true" className="mt-2.5 flex">
            {years.map((year, index) => (
              <span
                key={year}
                className={clsx(
                  "flex-1 text-center text-label tabular-nums",
                  at === index ? "text-ink" : "text-muted",
                )}
              >
                {year}
              </span>
            ))}
          </div>
        </div>
      </div>
      {over < last ? (
        <ul className="mt-3 flex justify-end gap-4 text-label font-medium text-muted">
          {[
            { name: "집계 완료", dashes: undefined },
            { name: "집계 중", dashes: "5 5" },
          ].map((stroke) => (
            <li key={stroke.name} className="flex items-center gap-1.5">
              <svg aria-hidden="true" width="25" height="2" stroke="currentColor" strokeWidth={2}>
                <path d="M0 1H25" strokeDasharray={stroke.dashes} />
              </svg>
              {stroke.name}
            </li>
          ))}
        </ul>
      ) : null}

      {point && at !== null ? (
        <CursorTip point={point} className="grid gap-1.5 text-small">
          <p className="font-semibold text-ink">
            {years[at]}년{years[at] >= openFrom ? " (집계 중)" : ""}
          </p>
          {[...lines]
            .sort((a, b) => b.perYear[at] - a.perYear[at])
            .map((line) => (
              <p key={line.name} className="flex items-center gap-2">
                <LineKey tone={line.tone} />
                <span className="font-semibold text-ink tabular-nums">
                  {line.perYear[at]}
                  {unit}
                </span>
                <span className="text-muted">{line.name}</span>
              </p>
            ))}
        </CursorTip>
      ) : null}
    </figure>
  );
}
