import { NEWS_KINDS, type NewsKind } from "./kinds";
import { venuesOf } from "./stats";
import type { NewsItem } from "./types";

// What a page's list of news can be narrowed by, and how it says what it shows. Pure, safe
// to import anywhere; the choice itself is in filter.ts.

const kindsOf = (items: readonly NewsItem[]) =>
  (Object.keys(NEWS_KINDS) as NewsKind[])
    .map((value) => ({ value, count: items.filter((item) => item.kind === value).length }))
    .filter((option) => option.count > 0);

export type NewsFilter = {
  /** Over the chips. */
  label: string;
  /** What the items are called and counted in: 논문, 편. */
  unit: string;
  counter: string;
  /** What there is to choose, with how many items each has. */
  options: (items: readonly NewsItem[]) => { value: string; count: number }[];
  valueOf: (item: NewsItem) => string | null;
  nameOf: (value: string) => string;
};

/** A paper's conference on /publications, the kind on /news. */
export const NEWS_FILTERS = {
  venue: {
    label: "학회",
    unit: "논문",
    counter: "편",
    options: venuesOf,
    valueOf: (item) => item.venueName,
    nameOf: (value) => value,
  },
  kind: {
    label: "종류",
    unit: "소식",
    counter: "건",
    options: kindsOf,
    valueOf: (item) => item.kind,
    nameOf: (value) => NEWS_KINDS[value as NewsKind],
  },
} satisfies Record<string, NewsFilter>;

/** The items that match any of the `names` chosen; all of them while none is. */
export const narrowedNews = (
  items: NewsItem[],
  { valueOf }: NewsFilter,
  names: readonly string[],
): NewsItem[] =>
  names.length ? items.filter((item) => names.includes(valueOf(item) ?? "")) : items;

/** The line under the chips; more than three choices are counted rather than named. */
export function newsStatusText(filter: NewsFilter, names: readonly string[], shown: number) {
  const { label, unit, counter, nameOf } = filter;
  const scope = !names.length
    ? "전체"
    : names.length > 3
      ? `선택한 ${label} ${names.length}개의`
      : names.map(nameOf).join(", ");
  return `${scope} ${unit} ${shown}${counter}을 표시하고 있습니다.`;
}
