"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

import { EmptyNotice } from "@/components/ui/EmptyNotice";
import { filterChipClassName } from "@/components/ui/filter-chip";
import { GroupHeading } from "@/components/ui/GroupHeading";
import {
  chosenFromHash,
  chosenNames,
  hashForChosen,
  toggleChosen,
  type Chosen,
} from "@/lib/news/filter";
import { NEWS_KINDS, newsByYear, type NewsKind } from "@/lib/news/kinds";
import { seriesOf, venuesOf, yearsOf } from "@/lib/news/stats";
import type { NewsItem } from "@/lib/types";

import { NewsList } from "./NewsList";
import { LINE_TONES, YearChart, type ChartLine } from "./YearChart";

const kindsOf = (items: NewsItem[]) =>
  (Object.keys(NEWS_KINDS) as NewsKind[])
    .map((value) => ({ value, count: items.filter((item) => item.kind === value).length }))
    .filter((option) => option.count > 0);

/** What a page's news can be narrowed by: a paper's conference on /publications, the kind on /news. */
const FILTERS = {
  venue: {
    label: "학회 · 학술지",
    options: venuesOf,
    valueOf: (item: NewsItem) => item.venueName,
    nameOf: (value: string) => value,
  },
  kind: {
    label: "종류",
    options: kindsOf,
    valueOf: (item: NewsItem) => item.kind,
    nameOf: (value: string) => NEWS_KINDS[value as NewsKind],
  },
};

const subscribeToHash = (onChange: () => void) => {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
};

/**
 * A page's news by year, newest first, narrowed by the chips on top: several
 * may be on, and an item matching any of them is shown. The choice is in the
 * address, so a link or the back button keeps it. A filter with one choice only
 * is left out. Papers have their number a year drawn over the list: all of
 * them, or a line for each conference chosen.
 */
export function NewsArchive({
  items,
  empty,
  by,
}: {
  items: NewsItem[];
  empty: string;
  by: keyof typeof FILTERS;
}) {
  const hash = useSyncExternalStore(
    subscribeToHash,
    () => window.location.hash,
    () => "",
  );
  // A clicked choice wins until the hash is changed from outside (e.g. a link).
  const [clicked, setClicked] = useState<Chosen | null>(null);
  useEffect(() => subscribeToHash(() => setClicked(null)), []);
  if (!items.length) return <EmptyNotice>{empty}</EmptyNotice>;

  const filter = FILTERS[by];
  const options = filter.options(items);
  const chosen =
    clicked ??
    chosenFromHash(
      hash,
      options.map((option) => option.value),
    );
  const names = chosenNames(chosen);
  const shown = names.length
    ? items.filter((item) => names.includes(filter.valueOf(item) ?? ""))
    : items;
  const choose = (next: Chosen) => {
    setClicked(next);
    window.history.replaceState(
      null,
      "",
      window.location.pathname + window.location.search + hashForChosen(next),
    );
  };

  return (
    <div className="grid gap-10 max-sm:gap-6">
      {options.length > 1 ? (
        <div>
          <p className="mb-2.5 text-label text-muted">{filter.label}</p>
          <div className="flex flex-wrap gap-2" role="group" aria-label={`${filter.label} 필터`}>
            {[{ value: null, count: items.length }, ...options].map(({ value, count }) => {
              const active = value === null ? !names.length : names.includes(value);
              return (
                <button
                  key={value ?? "all"}
                  type="button"
                  aria-pressed={active}
                  onClick={() => choose(value === null ? [] : toggleChosen(chosen, value))}
                  className={filterChipClassName(active)}
                >
                  {value === null ? "전체" : filter.nameOf(value)}
                  <span className="font-medium text-muted tabular-nums">{count}</span>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
      {by === "venue" ? <PaperChart items={items} shown={shown} chosen={chosen} /> : null}
      {newsByYear(shown).map((group) => (
        <section
          key={group.year ?? "undated"}
          aria-labelledby={`news-${group.year ?? "undated"}`}
          className="grid gap-5 max-sm:gap-3"
        >
          <GroupHeading
            id={`news-${group.year ?? "undated"}`}
            title={group.year ?? "날짜 미상"}
            count={`${group.items.length}건`}
          />
          <NewsList items={group.items} showKind={by === "kind"} />
        </section>
      ))}
    </div>
  );
}

/** Papers a year: all of them, or each chosen conference, those past the last colour added into one line. */
function PaperChart({
  items,
  shown,
  chosen,
}: {
  items: NewsItem[];
  shown: NewsItem[];
  chosen: Chosen;
}) {
  // The years stay the same whatever is chosen, so the lines can be compared.
  const years = yearsOf(items);
  if (years.length < 2) return null;

  const lines: ChartLine[] = chosen.slice(0, LINE_TONES.length).flatMap((name, place) =>
    name === null
      ? []
      : {
          ...seriesOf(
            name,
            shown.filter((item) => item.venueName === name),
            years,
          ),
          tone: LINE_TONES[place],
        },
  );
  const rest = chosenNames(chosen.slice(LINE_TONES.length));
  if (rest.length) {
    lines.push({
      ...seriesOf(
        `그 외 ${rest.length}곳`,
        shown.filter((item) => rest.includes(item.venueName ?? "")),
        years,
      ),
      tone: "text-muted",
    });
  }
  if (!lines.length) lines.push({ ...seriesOf("전체", items, years), tone: "text-green-700" });

  return (
    <YearChart
      title={`연도별 논문 수${lines.length === 1 ? ` · ${lines[0].name}` : ""}`}
      unit="편"
      years={years}
      lines={lines}
    />
  );
}
