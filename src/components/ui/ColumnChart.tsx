"use client";

import clsx from "clsx";

import { countTicks } from "@/lib/ui/curve";

import { ColumnLabels } from "./ColumnLabels";
import { CursorTip } from "./CursorTip";
import { LineKey } from "./LineKey";
import { useColumnPointer } from "./use-column-pointer";

/** One colour's part of a column: who is in it, by name. */
export type ColumnPart = { name: string; tone: string; people: string[] };

/**
 * How many people fall in each column, stacked by group. Pointing at a column,
 * tapping it or moving to it with the keyboard says who they are.
 */
export function ColumnChart({
  title,
  axis,
  columns,
}: {
  title: string;
  /** What the columns are, under them: "무단결석 횟수". */
  axis: string;
  columns: { key: string; label: string; name: string; alert?: boolean; parts: ColumnPart[] }[];
}) {
  const { at, point, leave, targetOf } = useColumnPointer();
  const totals = columns.map(({ parts }) =>
    parts.reduce((sum, { people }) => sum + people.length, 0),
  );
  const ticks = countTicks(Math.max(...totals), 4);
  const top = ticks[ticks.length - 1];

  return (
    <figure className="min-w-0">
      <figcaption className="font-semibold text-ink">{title}</figcaption>
      <div className="mt-8 flex gap-3 max-sm:gap-2" onMouseLeave={leave}>
        <div aria-hidden="true" className="relative h-44 w-5 shrink-0 max-sm:h-40">
          {ticks.map((tick) => (
            <span
              key={tick}
              className="absolute right-0 translate-y-1/2 text-label font-medium text-muted tabular-nums"
              style={{ bottom: `${(tick / top) * 100}%` }}
            >
              {tick}
            </span>
          ))}
        </div>
        <div className="min-w-0 flex-1">
          <div className="relative h-44 max-sm:h-40">
            {ticks.map((tick) => (
              <div
                key={tick}
                className={clsx(
                  "absolute inset-x-0 border-t",
                  tick ? "border-soft-line" : "border-line",
                )}
                style={{ bottom: `${(tick / top) * 100}%` }}
              />
            ))}
            <div className="absolute inset-0 flex">
              {columns.map((column, index) => (
                <div
                  key={column.key}
                  aria-label={`${column.name}: ${totals[index]}명${column.parts
                    .filter(({ people }) => people.length)
                    .map(({ name, people }) => `, ${name} ${people.join(" ")}`)
                    .join("")}`}
                  className={clsx(
                    "relative flex flex-1 flex-col items-center justify-end rounded-control",
                    at === index && "bg-ink/4",
                  )}
                  {...targetOf(index)}
                >
                  {/* The number stands above the bar, outside its height, so the bar is true to the scale. */}
                  <span
                    className="relative w-3/5 max-w-7 shrink-0"
                    style={{ height: `${(totals[index] / top) * 100}%` }}
                  >
                    {totals[index] ? (
                      <span className="absolute bottom-full left-1/2 mb-1 -translate-x-1/2 text-label font-semibold text-ink tabular-nums">
                        {totals[index]}
                      </span>
                    ) : null}
                    <span className="flex h-full flex-col gap-0.5 overflow-hidden rounded-t">
                      {column.parts.map(({ name, tone, people }) =>
                        people.length ? (
                          <span
                            key={name}
                            className={clsx("min-h-0 bg-current", tone)}
                            style={{ flex: people.length }}
                          />
                        ) : null,
                      )}
                    </span>
                  </span>
                </div>
              ))}
            </div>
          </div>
          <ColumnLabels columns={columns} at={at} />
          <p aria-hidden="true" className="mt-1.5 text-center text-label text-muted">
            {axis}
          </p>
        </div>
      </div>
      {point && at !== null ? (
        <CursorTip point={point} className="grid max-w-72 gap-1.5 text-small">
          <p className="font-semibold text-ink">
            {columns[at].name} · {totals[at]}명
          </p>
          {columns[at].parts
            .filter(({ people }) => people.length)
            .map(({ name, tone, people }) => (
              <p key={name} className="grid grid-cols-[auto_minmax(0,1fr)] gap-2">
                <span className="flex h-[1lh] items-center gap-2 text-muted">
                  <LineKey tone={tone} />
                  {name}
                </span>
                <span className="text-body">{people.join(", ")}</span>
              </p>
            ))}
        </CursorTip>
      ) : null}
    </figure>
  );
}
