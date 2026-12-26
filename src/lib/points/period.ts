import { newestFirst, pointsPeriod, type SeasonTerm } from "@/lib/seasons/name";

// Which period (two seasons counted together) the 활동 점수 page shows, and the
// season points can be given in. Pure, safe to import anywhere.

export type SeasonRow = {
  name: string;
  year: number;
  term: SeasonTerm;
  startsOn: string;
  counts: boolean;
};

export type Period = {
  /** "2027-1", as the address has it. */
  key: string;
  /** "27-겨울 · 27-1". */
  label: string;
  startsOn: string;
  /** Any of its seasons counts points. */
  counts: boolean;
  /** The first day of its first season that counts them. */
  countsFrom: string | null;
};

/** The periods of the stored seasons, newest first. */
export function periodsOf(seasons: readonly SeasonRow[]): Period[] {
  const periods = new Map<string, Period>();
  for (const season of [...seasons].sort(newestFirst).reverse()) {
    const { key, seasons: names } = pointsPeriod(season.year, season.term);
    const known = periods.get(key);
    const countsFrom = season.counts ? season.startsOn : null;
    if (known) {
      known.counts ||= season.counts;
      known.countsFrom ??= countsFrom;
    } else {
      periods.set(key, {
        key,
        label: names.join(" · "),
        startsOn: season.startsOn,
        counts: season.counts,
        countsFrom,
      });
    }
  }
  return [...periods.values()].reverse();
}

/** The period asked for, else the one today is in, else the newest there is. */
export const periodToOpen = (periods: readonly Period[], today: string, asked?: string) =>
  periods.find((period) => period.key === asked) ??
  periods.find((period) => period.startsOn <= today) ??
  periods[0];
