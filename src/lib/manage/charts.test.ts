import { describe, expect, it } from "vitest";

import { monthlyRates, plottedGenerations, splitColumns } from "./charts";
import { countBuckets, type OverviewStats } from "./stats";

const member = (name: string, generation: number, talks = 0) => ({
  id: name,
  name,
  generation,
  points: 0,
  absences: 0,
  talks,
});
const stats: OverviewStats = {
  counts_points: true,
  threshold: -5,
  generations: [7, 8],
  months: [
    { month: "2026-07", rates: [{ generation: 8, attended: 3, marked: 4 }] },
    { month: "2026-08", rates: [{ generation: 7, attended: 1, marked: 1 }] },
  ],
  programs: [],
  members: [member("a", 9), member("b", 8), member("c", 8, 1)],
};

describe("the overview's plots", () => {
  it("show each generation asked for or active once, oldest first", () => {
    expect(plottedGenerations(stats)).toEqual([7, 8, 9]);
  });

  it("break a generation's line where it was not asked for", () => {
    expect(monthlyRates(stats, 8)).toEqual({ values: [75, null], details: ["3 / 4", null] });
  });

  it("split a column by generation, the empty parts too", () => {
    const [none, once] = splitColumns(
      countBuckets(stats.members, ({ talks }) => talks),
      [{ generation: 8 }, { generation: 9 }],
      ({ name }) => name.toUpperCase(),
    );
    expect(none.parts.map(({ people }) => people)).toEqual([["B"], ["A"]]);
    expect(once.parts.map(({ people }) => people)).toEqual([["C"], []]);
  });
});
