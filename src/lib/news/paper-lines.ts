import { type Chosen, chosenNames } from "./filter";
import { seriesOf, type YearSeries } from "./stats";
import type { NewsItem } from "./types";

/**
 * A line of the chart of papers: a conference in the place it was chosen in, which keeps its
 * colour while others come and go; "rest" for those past the last colour; or "all" the papers.
 */
export type PaperLine = YearSeries & { place: number | "rest" | "all" };

/**
 * The lines for what is chosen: one for each conference, those past the first `places` added
 * into one, and with none chosen all the papers together.
 */
export function paperLines(
  papers: readonly Pick<NewsItem, "date" | "venueName">[],
  chosen: Chosen,
  years: readonly number[],
  places: number,
): PaperLine[] {
  const at = (names: readonly string[]) =>
    papers.filter(({ venueName }) => venueName !== null && names.includes(venueName));
  const lines: PaperLine[] = chosen
    .slice(0, places)
    .flatMap((name, place) =>
      name === null ? [] : { ...seriesOf(name, at([name]), years), place },
    );
  const rest = chosenNames(chosen.slice(places));
  if (rest.length) {
    lines.push({ ...seriesOf(`그 외 ${rest.length}곳`, at(rest), years), place: "rest" });
  }
  return lines.length ? lines : [{ ...seriesOf("전체", papers, years), place: "all" }];
}
