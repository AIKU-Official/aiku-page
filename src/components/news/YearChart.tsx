"use client";

import { LineChart } from "@/components/ui/LineChart";
import { openYearFrom, type YearSeries } from "@/lib/news/stats";
import { useToday } from "@/lib/studio/use-today";

/** How many a year, all together or a line for each of several. */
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
  lines: (YearSeries & { tone: string })[];
}) {
  const openFrom = openYearFrom(useToday());
  return (
    <LineChart
      title={title}
      unit={unit}
      columns={years.map((year) => ({
        key: String(year),
        label: String(year),
        name: `${year}년`,
        open: year >= openFrom,
      }))}
      lines={lines.map(({ name, tone, count, perYear }) => ({
        name,
        tone,
        count,
        values: perYear,
      }))}
    />
  );
}
