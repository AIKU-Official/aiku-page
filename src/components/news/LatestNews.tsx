"use client";

import { useState } from "react";

import { PageSteps } from "@/components/ui/PageSteps";
import { SectionHead } from "@/components/ui/Section";
import type { NewsItem } from "@/lib/news/types";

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
        <PageSteps
          page={page}
          pages={pages}
          what="소식"
          onPage={setPage}
          className="mb-10 max-lg:mb-8 max-sm:mb-5"
        />
      </div>
      <div key={page} className={page ? "motion-safe:animate-fade" : undefined}>
        <NewsList items={items.slice(page * PER_PAGE, (page + 1) * PER_PAGE)} />
      </div>
    </div>
  );
}
