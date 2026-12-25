import clsx from "clsx";

import { PaperLinks } from "@/components/news/PaperLinks";
import { pillClassName } from "@/components/ui/Pill";
import { formatNewsDate } from "@/lib/news/format-date";
import type { NewsItem } from "@/lib/types";

/**
 * The papers or the awards on a profile, from the news they are in. A paper is
 * its title over its venue, an award its contest with the prize beside it.
 */
export function AchievementList({ items }: { items: NewsItem[] }) {
  return (
    <ul className="divide-y divide-soft-line border-y border-soft-line">
      {items.map((item) => {
        // A contest that is not recorded leaves the prize as the title.
        const contest = item.kind === "award" ? item.venue : "";
        const title = contest || item.title;
        const below = item.kind === "award" ? item.summary : item.venue;
        return (
          <li key={item.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-2 py-4">
            <span className="w-16 shrink-0 text-small text-muted tabular-nums">
              {/* To the month, as an AIKUTHON's. */}
              {formatNewsDate(item.date?.slice(0, 7))}
            </span>
            <span className="min-w-0 flex-1">
              {item.linkUrl ? (
                <a
                  href={item.linkUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="block font-semibold break-words text-ink underline-offset-4 hover:underline"
                >
                  {title}
                </a>
              ) : (
                <span className="block font-semibold break-words text-ink">{title}</span>
              )}
              {below ? <span className="mt-0.5 block text-small text-muted">{below}</span> : null}
            </span>
            {contest ? (
              <span className={clsx(pillClassName, "bg-surface-soft text-body")}>{item.title}</span>
            ) : null}
            {/* On phones under the title, which needs the width. */}
            <PaperLinks
              title={title}
              links={item.links}
              className="max-sm:w-full max-sm:pl-[4.75rem]"
            />
          </li>
        );
      })}
    </ul>
  );
}
