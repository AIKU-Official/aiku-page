import { describe, expect, it } from "vitest";

import { periodsOf, periodToOpen, type SeasonRow } from "./period";

const season = (
  name: string,
  year: number,
  term: SeasonRow["term"],
  startsOn: string,
  counts: boolean,
) => ({
  name,
  year,
  term,
  startsOn,
  counts,
});
const SEASONS = [
  season("27-겨울", 2027, "winter", "2027-01-01", true),
  season("26-2", 2026, "2", "2026-09-01", false),
  season("26-여름", 2026, "summer", "2026-07-01", false),
];

describe("periodsOf", () => {
  it("pairs the seasons that are counted together, newest first", () => {
    expect(periodsOf(SEASONS)).toEqual([
      {
        key: "2027-1",
        label: "27-겨울 · 27-1",
        startsOn: "2027-01-01",
        counts: true,
        countsFrom: "2027-01-01",
      },
      {
        key: "2026-2",
        label: "26-여름 · 26-2",
        startsOn: "2026-07-01",
        counts: false,
        countsFrom: null,
      },
    ]);
  });
});

describe("periodToOpen", () => {
  const periods = periodsOf(SEASONS);
  it("opens the one asked for, else today's", () => {
    expect(periodToOpen(periods, "2026-12-27")?.key).toBe("2026-2");
    expect(periodToOpen(periods, "2027-01-01")?.key).toBe("2027-1");
    expect(periodToOpen(periods, "2026-12-27", "2027-1")?.key).toBe("2027-1");
    expect(periodToOpen(periods, "2026-12-27", "nonsense")?.key).toBe("2026-2");
  });
});
