import type { NewsItem } from "@/lib/types";

/**
 * What an item is headed by, and the small print that goes with it: a paper is
 * its title, with its venue; an award is its contest, with the prize. An award
 * whose contest is not recorded is headed by the prize.
 */
export function newsHeading({ kind, title, venue }: Pick<NewsItem, "kind" | "title" | "venue">): {
  heading: string;
  detail: string;
} {
  return kind === "award" && venue
    ? { heading: venue, detail: title }
    : { heading: title, detail: venue };
}
