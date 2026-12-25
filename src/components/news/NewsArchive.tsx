"use client";

import { useState } from "react";

import { EmptyNotice } from "@/components/ui/EmptyNotice";
import { filterChipClassName } from "@/components/ui/filter-chip";
import { GroupHeading } from "@/components/ui/GroupHeading";
import { NEWS_KINDS, newsByYear, type NewsKind } from "@/lib/news/kinds";
import type { NewsItem } from "@/lib/types";

import { NewsList } from "./NewsList";

/**
 * A page's news by year, newest first, narrowed to one kind by the chips.
 * A kind with nothing in it has no chip, and one kind alone needs none.
 */
export function NewsArchive({
  items,
  empty,
  showKind,
}: {
  items: NewsItem[];
  empty: string;
  showKind?: boolean;
}) {
  const [kind, setKind] = useState<NewsKind | null>(null);
  if (!items.length) return <EmptyNotice>{empty}</EmptyNotice>;

  const kinds = (Object.keys(NEWS_KINDS) as NewsKind[])
    .map((value) => ({ value, count: items.filter((item) => item.kind === value).length }))
    .filter((option) => option.count > 0);
  const shown = kind ? items.filter((item) => item.kind === kind) : items;

  return (
    <div className="grid gap-10 max-sm:gap-6">
      {kinds.length > 1 ? (
        <div className="flex flex-wrap gap-2" role="group" aria-label="소식 종류 필터">
          {[{ value: null, count: items.length }, ...kinds].map((option) => (
            <button
              key={option.value ?? "all"}
              type="button"
              aria-pressed={kind === option.value}
              onClick={() => setKind(option.value)}
              className={filterChipClassName(kind === option.value)}
            >
              {option.value ? NEWS_KINDS[option.value] : "전체"}
              <span className="font-medium text-muted tabular-nums">{option.count}</span>
            </button>
          ))}
        </div>
      ) : null}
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
          <NewsList items={group.items} showKind={showKind} />
        </section>
      ))}
    </div>
  );
}
