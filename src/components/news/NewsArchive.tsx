"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { EmptyNotice } from "@/components/ui/EmptyNotice";
import { filterChipClassName } from "@/components/ui/filter-chip";
import { FilterStatus } from "@/components/ui/FilterStatus";
import { GroupHeading } from "@/components/ui/GroupHeading";
import { PageSteps } from "@/components/ui/PageSteps";
import {
  chosenNames,
  hashForView,
  toggleChosen,
  viewFromHash,
  type Chosen,
  type NewsView,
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
    label: "학회",
    unit: "논문",
    counter: "편",
    options: venuesOf,
    valueOf: (item: NewsItem) => item.venueName,
    nameOf: (value: string) => value,
  },
  kind: {
    label: "종류",
    unit: "소식",
    counter: "건",
    options: kindsOf,
    valueOf: (item: NewsItem) => item.kind,
    nameOf: (value: string) => NEWS_KINDS[value as NewsKind],
  },
};

/** How many items a page of the list holds. */
const PER_PAGE = 20;

const subscribeToHash = (onChange: () => void) => {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
};

/**
 * A page's news by year, newest first and twenty at a time, narrowed by the chips on top: several
 * may be on, and an item matching any of them is shown. The choice is in the
 * address with the page, so a link or the back button keeps them. A filter with one choice only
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
  const [clicked, setClicked] = useState<NewsView | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => subscribeToHash(() => setClicked(null)), []);
  if (!items.length) return <EmptyNotice>{empty}</EmptyNotice>;

  const filter = FILTERS[by];
  const options = filter.options(items);
  const view =
    clicked ??
    viewFromHash(
      hash,
      options.map((option) => option.value),
    );
  const { chosen } = view;
  const names = chosenNames(chosen);
  const shown = names.length
    ? items.filter((item) => names.includes(filter.valueOf(item) ?? ""))
    : items;
  const pages = Math.ceil(shown.length / PER_PAGE);
  const page = Math.min(view.page, pages - 1);
  // A year split over two pages keeps its whole number on both.
  const perYear = new Map(newsByYear(shown).map((group) => [group.year, group.items.length]));

  const go = (next: NewsView) => {
    setClicked(next);
    window.history.replaceState(
      null,
      "",
      window.location.pathname + window.location.search + hashForView(next),
    );
  };
  // Another choice starts from its newest again.
  const choose = (next: Chosen) => go({ chosen: next, page: 0 });
  const turnTo = (next: number) => {
    go({ chosen, page: next });
    listRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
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
          <FilterStatus active={names.length > 0} onReset={() => choose([])}>
            {names.length
              ? `${names.length > 3 ? `선택한 ${filter.label} ${names.length}개의` : names.map(filter.nameOf).join(", ")} ${filter.unit} ${shown.length}${filter.counter}을 보고 있습니다.`
              : `전체 ${filter.unit} ${shown.length}${filter.counter}을 보고 있습니다.`}
          </FilterStatus>
        </div>
      ) : null}
      {by === "venue" ? <PaperChart items={items} shown={shown} chosen={chosen} /> : null}
      <div
        ref={listRef}
        className="grid scroll-mt-[calc(var(--header-height)+24px)] gap-10 max-sm:gap-6"
      >
        {newsByYear(shown.slice(page * PER_PAGE, (page + 1) * PER_PAGE)).map((group) => (
          <section
            key={group.year ?? "undated"}
            aria-labelledby={`news-${group.year ?? "undated"}`}
            className="grid gap-5 max-sm:gap-3"
          >
            <GroupHeading
              id={`news-${group.year ?? "undated"}`}
              title={group.year ?? "날짜 미상"}
              count={`${perYear.get(group.year)}건`}
            />
            <NewsList items={group.items} showKind={by === "kind"} />
          </section>
        ))}
        <PageSteps page={page} pages={pages} what={filter.unit} onPage={turnTo} />
      </div>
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
