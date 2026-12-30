"use client";

import clsx from "clsx";

import { countTicks } from "@/lib/ui/curve";
import { columnCentre, depthOf, lineShape } from "@/lib/ui/line-shape";

import { ColumnLabels } from "./ColumnLabels";
import { type CursorPoint, CursorTip } from "./CursorTip";
import { LineKey } from "./LineKey";
import { useColumnPointer } from "./use-column-pointer";

/** A line of the chart: its tone sets the colour of its stroke, dots and key. */
export type ChartLine = {
  name: string;
  tone: string;
  /** One for each column; null where there is nothing to say. */
  values: (number | null)[];
  /** Beside its name in the key: how many in all. */
  count?: number;
  /** What each value is made of, after it beside the cursor: "31 / 38". */
  details?: (string | null)[];
};

/** A place along the chart: a year, a month. `open` while it is still being counted. */
export type ChartColumn = { key: string; label: string; name: string; open?: boolean };

/**
 * Values over time as smooth lines: one with its numbers on it, or several with
 * their names above. Pointing at a column, tapping it or moving to it with the
 * keyboard shows every line's value there. The way to a column still counted is
 * dashed, as more may come. Drawn in per cent of its box, so it fits any width at once.
 */
export function LineChart({
  title,
  unit,
  columns,
  lines,
  ticks: given,
  plain = false,
}: {
  title: string;
  /** What one is counted in: "편". */
  unit: string;
  columns: ChartColumn[];
  lines: ChartLine[];
  /** The values drawn across, lowest first; whole counts from 0 when not given. */
  ticks?: number[];
  /** Without the card around it and the key above it, which its place has already. */
  plain?: boolean;
}) {
  const { at, point, leave, targetOf } = useColumnPointer();

  const ticks =
    given ?? countTicks(Math.max(...lines.flatMap((line) => line.values.map((n) => n ?? 0))));
  const bottom = ticks[0];
  const top = ticks[ticks.length - 1];
  const y = (value: number) => `${depthOf(value, bottom, top)}%`;
  // The last complete column.
  const over = columns.filter((column) => !column.open).length - 1;
  const single = lines.length === 1;

  return (
    <figure className={plain ? "min-w-0" : "card px-6 py-5 max-sm:px-4 max-sm:py-4"}>
      <figcaption className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <span className="font-semibold text-ink">{title}</span>
        {single || plain ? null : (
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-small text-body">
            {lines.map((line) => (
              <li key={line.name} className="flex items-center gap-1.5">
                <LineKey tone={line.tone} />
                {line.name}
                {line.count === undefined ? null : (
                  <span className="font-medium text-muted tabular-nums">{line.count}</span>
                )}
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
              style={{ top: y(tick) }}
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
                  tick === bottom ? "border-line" : "border-soft-line",
                )}
                style={{ top: y(tick) }}
              />
            ))}
            {at !== null ? (
              <div
                className="absolute inset-y-0 border-l border-line-strong"
                style={{ left: `${columnCentre(at, columns.length)}%` }}
              />
            ) : null}
            {lines.map((line) => (
              <Line
                key={line.name}
                line={line}
                scale={[bottom, top]}
                over={over}
                filled={single && !plain}
                numbered={single}
              />
            ))}
            <div className="absolute inset-0 flex">
              {columns.map((column, index) => (
                <div
                  key={column.key}
                  aria-label={`${column.name}: ${lines.map((line) => `${line.name} ${line.values[index] === null ? "기록 없음" : `${line.values[index]}${unit}`}`).join(", ")}`}
                  className="flex-1 rounded-control"
                  {...targetOf(index)}
                />
              ))}
            </div>
          </div>
          <ColumnLabels columns={columns} at={at} />
        </div>
      </div>
      {over < columns.length - 1 ? <StrokeKey /> : null}

      {point && at !== null ? (
        <ValuesTip point={point} column={columns[at]} at={at} lines={lines} unit={unit} />
      ) : null}
    </figure>
  );
}

/** One line with its dots: `filled` tints what is under it, `numbered` writes each value over its dot. */
function Line({
  line,
  scale,
  over,
  filled,
  numbered,
}: {
  line: ChartLine;
  scale: readonly [bottom: number, top: number];
  over: number;
  filled: boolean;
  numbered: boolean;
}) {
  const shape = lineShape(line.values, scale, over);
  if (!shape) return null;
  return (
    <div className={clsx("absolute inset-0 motion-safe:animate-fade", line.tone)}>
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
        {filled ? (
          <path d={shape.area} fill="currentColor" fillOpacity={0.1} stroke="none" />
        ) : null}
        {shape.solid ? <path d={shape.solid} vectorEffect="non-scaling-stroke" /> : null}
        {shape.dashed ? (
          <path d={shape.dashed} vectorEffect="non-scaling-stroke" strokeDasharray="5 5" />
        ) : null}
      </svg>
      {shape.dots.map((dot) => (
        <span
          key={dot.index}
          className="absolute size-2.5 -translate-1/2 rounded-full border-2 border-surface bg-current"
          style={{ left: `${dot.x}%`, top: `${dot.y}%` }}
        >
          {numbered ? (
            <span className="absolute bottom-full left-1/2 mb-1 -translate-x-1/2 text-small font-semibold text-ink tabular-nums">
              {dot.value}
            </span>
          ) : null}
        </span>
      ))}
    </div>
  );
}

/** What the solid and the dashed stretch of a line mean, under a chart that has both. */
function StrokeKey() {
  return (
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
  );
}

/** Every line's value at one column beside the cursor, the highest first. */
function ValuesTip({
  point,
  column,
  at,
  lines,
  unit,
}: {
  point: CursorPoint;
  column: ChartColumn;
  at: number;
  lines: ChartLine[];
  unit: string;
}) {
  return (
    <CursorTip point={point} className="grid gap-1.5 text-small">
      <p className="font-semibold text-ink">
        {column.name}
        {column.open ? " (집계 중)" : ""}
      </p>
      {[...lines]
        .filter((line) => line.values[at] !== null)
        .sort((a, b) => (b.values[at] ?? 0) - (a.values[at] ?? 0))
        .map((line) => (
          <p key={line.name} className="flex items-center gap-2">
            <LineKey tone={line.tone} />
            <span className="font-semibold text-ink tabular-nums">
              {line.values[at]}
              {unit}
            </span>
            <span className="text-muted">
              {line.name}
              {line.details?.[at] ? ` · ${line.details[at]}` : ""}
            </span>
          </p>
        ))}
    </CursorTip>
  );
}
