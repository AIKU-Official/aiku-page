import type { NewsItem } from "@/lib/types";

/** What a news item can be (news.kind), in the order the filter offers them, with its name on the site. */
export const NEWS_KINDS = { paper: "논문", award: "수상", notice: "소식" } as const;
export type NewsKind = keyof typeof NEWS_KINDS;

/** Which page lists which kinds. The home page shows the latest of them all. */
export const NEWS_PAGE_KINDS = {
  news: ["award", "notice"],
  publications: ["paper"],
} as const satisfies Record<string, readonly NewsKind[]>;

export const isNewsKind = (value: string): value is NewsKind => Object.hasOwn(NEWS_KINDS, value);

/** The items by the year of their date, in the order given; those without a date under a null year. */
export function newsByYear(
  items: readonly NewsItem[],
): { year: string | null; items: NewsItem[] }[] {
  const years: { year: string | null; items: NewsItem[] }[] = [];
  for (const item of items) {
    const year = item.date?.slice(0, 4) ?? null;
    const group = years.find((candidate) => candidate.year === year);
    if (group) group.items.push(item);
    else years.push({ year, items: [item] });
  }
  return years;
}
