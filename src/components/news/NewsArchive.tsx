"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { ManageButton } from "@/components/edit/ManageButton";
import { EmptyNotice } from "@/components/ui/EmptyNotice";
import { FilterChips } from "@/components/ui/FilterChips";
import { FilterStatus } from "@/components/ui/FilterStatus";
import { GroupHeading } from "@/components/ui/GroupHeading";
import { PageSteps } from "@/components/ui/PageSteps";
import { narrowedNews, NEWS_FILTERS, newsStatusText } from "@/lib/news/archive";
import {
  type Chosen,
  chosenNames,
  hashForView,
  type NewsView,
  offeredOf,
  toggleChosen,
  viewFromHash,
} from "@/lib/news/filter";
import { newsByYear } from "@/lib/news/kinds";
import type { NewsItem } from "@/lib/news/types";
import { useCan } from "@/lib/ops/client";
import { useHashChoice } from "@/lib/ui/use-hash-choice";

import { NewsList } from "./NewsList";
import { YearChart } from "./YearChart";

// Downloaded only by those who open it; the page itself is for everyone.
const NewsEditor = dynamic(() => import("./NewsEditor").then((module) => module.NewsEditor));

/** How many items a page of the list holds. */
const PER_PAGE = 20;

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
  by: keyof typeof NEWS_FILTERS;
}) {
  const filter = NEWS_FILTERS[by];
  const every = filter.options(items);
  const options = every.length > 1 ? every : [];
  const values = options.map((option) => option.value);
  const [view, go] = useHashChoice<NewsView>((hash) => viewFromHash(hash, values), hashForView);
  const listRef = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const paper = by === "venue";
  const edits = useCan()(paper ? "publications:write" : "news:write");
  // The item being edited, or a new one.
  const [editing, setEditing] = useState<NewsItem | "new" | null>(null);
  const add = edits ? (
    <ManageButton
      kind="add"
      label={paper ? "논문 추가" : "소식 추가"}
      onClick={() => setEditing("new")}
    />
  ) : null;
  const editor = editing ? (
    <NewsEditor
      item={editing === "new" ? null : editing}
      paper={paper}
      onSaved={router.refresh}
      onClose={() => setEditing(null)}
    />
  ) : null;
  if (!items.length) {
    return (
      <div className="grid gap-4">
        <EmptyNotice>{empty}</EmptyNotice>
        {add ? <div className="justify-self-end">{add}</div> : null}
        {editor}
      </div>
    );
  }

  const chosen = offeredOf(view.chosen, values);
  const names = chosenNames(chosen);
  const shown = narrowedNews(items, filter, names);
  const pages = Math.ceil(shown.length / PER_PAGE);
  const page = Math.min(view.page, pages - 1);
  // A year split over two pages keeps its whole number on both.
  const perYear = new Map(newsByYear(shown).map((group) => [group.year, group.items.length]));

  // Another choice starts from its newest again.
  const choose = (next: Chosen) => go({ chosen: next, page: 0 });
  const turnTo = (next: number) => {
    go({ chosen, page: next });
    listRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className="grid gap-10 max-sm:gap-6">
      {options.length ? (
        <div>
          <p className="mb-2.5 text-label text-muted">{filter.label}</p>
          <FilterChips
            label={`${filter.label} 필터`}
            options={[
              { value: null, text: "전체", count: items.length },
              ...options.map((option) => ({ ...option, text: filter.nameOf(option.value) })),
            ]}
            isOn={(value) => (value === null ? !names.length : names.includes(value))}
            onPress={(value) => choose(value === null ? [] : toggleChosen(chosen, value))}
          />
          <FilterStatus active={names.length > 0} onReset={() => choose([])} action={add}>
            {newsStatusText(filter, names, shown.length)}
          </FilterStatus>
        </div>
      ) : null}
      {paper ? <YearChart papers={items} chosen={chosen} /> : null}
      <div
        ref={listRef}
        className="grid scroll-mt-[calc(var(--header-height)+24px)] gap-10 max-sm:gap-6"
      >
        {newsByYear(shown.slice(page * PER_PAGE, (page + 1) * PER_PAGE)).map((group, index) => (
          <section
            key={group.year ?? "undated"}
            aria-labelledby={`news-${group.year ?? "undated"}`}
            className="grid gap-5 max-sm:gap-3"
          >
            <GroupHeading
              id={`news-${group.year ?? "undated"}`}
              title={group.year ?? "날짜 미상"}
              count={`${perYear.get(group.year)}${filter.counter}`}
              // With one kind only there is no filter, and so no line above to hold it.
              action={options.length || index ? null : add}
            />
            <NewsList
              items={group.items}
              showKind={by === "kind"}
              onEdit={edits ? setEditing : undefined}
            />
          </section>
        ))}
        <PageSteps page={page} pages={pages} what={filter.unit} onPage={turnTo} />
      </div>
      {editor}
    </div>
  );
}
