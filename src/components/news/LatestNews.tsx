"use client";

import { useState } from "react";

import { SectionHead } from "@/components/layout/Section";
import { StepButton } from "@/components/ui/StepButton";
import type { NewsItem } from "@/lib/types";

import { NewsList } from "./NewsList";

const PER_PAGE = 3;

/**
 * The home page's news under its heading, three at a time from the newest, with
 * < and > to the ones before and after. The arrows sit beside the heading, so
 * they stay in place while the rows' heights change.
 */
export function LatestNews({ items }: { items: NewsItem[] }) {
  const [page, setPage] = useState(0);
  const pages = Math.ceil(items.length / PER_PAGE);
  return (
    <div>
      <div className="flex items-end justify-between gap-4">
        <SectionHead eyebrow="News" title="최근 소식" />
        {pages > 1 ? (
          <div className="mb-10 flex items-center gap-1 max-lg:mb-8 max-sm:mb-5">
            <StepButton
              to="previous"
              label="이전 소식"
              disabled={page === 0}
              onClick={() => setPage(page - 1)}
            />
            <span
              aria-live="polite"
              className="min-w-14 text-center text-small text-muted tabular-nums"
            >
              {page + 1} / {pages}
            </span>
            <StepButton
              to="next"
              label="다음 소식"
              disabled={page === pages - 1}
              onClick={() => setPage(page + 1)}
            />
          </div>
        ) : null}
      </div>
      <div key={page} className={page ? "motion-safe:animate-fade" : undefined}>
        <NewsList items={items.slice(page * PER_PAGE, (page + 1) * PER_PAGE)} />
      </div>
    </div>
  );
}
