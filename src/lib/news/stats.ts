/** Something counted: how many of the items it holds, and how many in each of the years asked for. */
export type YearSeries = { name: string; count: number; perYear: number[] };

type Dated = { date: string | null };

/** Every year from the first item's to the last one's, those with none in between too. */
export function yearsOf(items: readonly Dated[]): number[] {
  const known = items.flatMap((item) => (item.date ? [Number(item.date.slice(0, 4))] : []));
  if (!known.length) return [];
  const first = Math.min(...known);
  return Array.from({ length: Math.max(...known) - first + 1 }, (_, index) => first + index);
}

export const seriesOf = (
  name: string,
  items: readonly Dated[],
  years: readonly number[],
): YearSeries => ({
  name,
  count: items.length,
  perYear: years.map(
    (year) => items.filter((item) => item.date?.slice(0, 4) === String(year)).length,
  ),
});

/** The conferences and journals the papers appeared at, the one with most first. */
export function venuesOf(
  items: readonly { venueName: string | null }[],
): { value: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const { venueName } of items) {
    if (venueName) counts.set(venueName, (counts.get(venueName) ?? 0) + 1);
  }
  return [...counts]
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value, "ko"));
}
