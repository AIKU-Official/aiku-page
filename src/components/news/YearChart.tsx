"use client";

import { LINE_TONES } from "@/components/ui/LineKey";
import { LineChart } from "@/components/ui/LineChart";
import type { Chosen } from "@/lib/news/filter";
import { type PaperLine, paperLines } from "@/lib/news/paper-lines";
import { openYearFrom, yearsOf } from "@/lib/news/stats";
import type { NewsItem } from "@/lib/news/types";
import { useToday } from "@/lib/time/use-today";

const toneOf = ({ place }: PaperLine) =>
  place === "all" ? "text-green-700" : place === "rest" ? "text-muted" : LINE_TONES[place];

/** Papers a year: all of them, or a line for each conference chosen, those past the last colour added into one. */
export function YearChart({ papers, chosen }: { papers: NewsItem[]; chosen: Chosen }) {
  const openFrom = openYearFrom(useToday());
  // The years stay the same whatever is chosen, so the lines can be compared.
  const years = yearsOf(papers);
  if (years.length < 2) return null;
  const lines = paperLines(papers, chosen, years, LINE_TONES.length);
  return (
    <LineChart
      title={`연도별 논문 수${lines.length === 1 ? ` · ${lines[0].name}` : ""}`}
      unit="편"
      columns={years.map((year) => ({
        key: String(year),
        label: String(year),
        name: `${year}년`,
        open: year >= openFrom,
      }))}
      lines={lines.map((line) => ({
        name: line.name,
        tone: toneOf(line),
        count: line.count,
        values: line.perYear,
      }))}
    />
  );
}
