import { describe, expect, it } from "vitest";

import { semestersOf, tally } from "./semesters";
import type { ActivitySession, PointEntry } from "./types";

const SEASONS = [
  { id: "summer", year: 2026, term: "summer", startsOn: "2026-07-01", endsOn: "2026-08-31" },
  { id: "autumn", year: 2026, term: "2", startsOn: "2026-09-01", endsOn: "2027-01-04" },
  { id: "winter", year: 2027, term: "winter", startsOn: "2027-01-05", endsOn: "2027-02-28" },
] as const;

const entry = (date: string | null, points: number): PointEntry => ({
  date,
  title: "",
  label: "",
  points,
  event: null,
});
const mark = (
  seasonId: string,
  date: string,
  kind: ActivitySession["kind"] = "seminar",
  order = 0,
) => ({
  seasonId,
  order,
  session: { date, title: kind, kind, kindLabel: kind, status: "present" as const, reason: "" },
});

describe("tally", () => {
  it("adds the points up, newest first, and says when they mean 재이수", () => {
    const { entries, total, atRisk } = tally([
      entry(null, -0.1),
      entry("2026-09-03", -0.2),
      entry("2026-09-10", -4.7),
    ]);
    expect(entries.map(({ date }) => date)).toEqual(["2026-09-10", "2026-09-03", null]);
    expect(total).toBe(-5);
    expect(atRisk).toBe(true);
    expect(tally([entry("2026-09-10", -4.9)]).atRisk).toBe(false);
  });
});

describe("semestersOf", () => {
  it("counts summer with the 2nd term and winter with the 1st, newest first", () => {
    const semesters = semestersOf(
      SEASONS,
      {
        marks: [mark("autumn", "2026-09-10"), mark("summer", "2026-07-02")],
        points: [
          { seasonId: "summer", entry: entry("2026-07-02", 1) },
          { seasonId: "winter", entry: entry("2027-01-07", 2) },
          { seasonId: null, entry: entry("2027-01-08", 9) },
        ],
      },
      "2027-01-10",
    );
    expect(semesters.map(({ semester, total }) => [semester, total])).toEqual([
      ["27-겨울 · 27-1", 2],
      ["26-여름 · 26-2", 1],
    ]);
    expect(semesters[1].sessions.map(({ date }) => date)).toEqual(["2026-07-02", "2026-09-10"]);
  });

  it("has this semester from its first day, at zero", () => {
    expect(semestersOf([], { marks: [], points: [] }, "2027-01-01")).toEqual([
      { semester: "27-겨울 · 27-1", sessions: [], entries: [], total: 0, atRisk: false },
    ]);
    const before = semestersOf(SEASONS, { marks: [], points: [] }, "2027-01-04");
    expect(before.map(({ semester }) => semester)).toEqual(["26-여름 · 26-2"]);
  });

  it("orders a day as it runs and leaves after-parties off the calendar", () => {
    const [semester] = semestersOf(
      SEASONS,
      {
        marks: [
          mark("autumn", "2026-09-10", "afterparty", 9),
          mark("autumn", "2026-09-10", "seminar", 4),
          mark("autumn", "2026-09-10", "deepintodeep", 1),
        ],
        points: [],
      },
      "2026-09-10",
    );
    expect(semester.sessions.map(({ kind }) => kind)).toEqual(["deepintodeep", "seminar"]);
  });
});
