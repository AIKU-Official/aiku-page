import { describe, expect, it } from "vitest";

import { addDays, monthEnd, weekStart } from "@/lib/time/days";

import {
  asHeld,
  currentRun,
  halfYearStart,
  rangeLabel,
  sessionsSoFar,
  standing,
  timelineDays,
} from "./timeline";

const session = (number: number, date: string, season = "26-2") => ({
  number,
  date,
  until: null,
  season,
});

describe("timeline", () => {
  it("starts on the Monday of the week", () => {
    expect(weekStart("2026-11-13")).toBe("2026-11-09"); // Friday
    expect(weekStart("2026-11-15")).toBe("2026-11-09"); // Sunday ends the week
    expect(weekStart("2026-11-09")).toBe("2026-11-09");
  });

  it("lists four weeks of days across a month end", () => {
    const days = timelineDays("2026-11-09");
    expect(days).toHaveLength(28);
    expect(days.at(-1)!.iso).toBe("2026-12-06");
    expect(days.find((d) => d.monthStart)!.iso).toBe("2026-12-01");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });

  it("labels the range", () => {
    expect(rangeLabel("2026-11-09")).toBe("11월 9일 – 12월 6일");
  });

  it("finds the end of a month ahead, across a year", () => {
    expect(monthEnd("2026-11-13", 4)).toBe("2027-03-31");
    expect(monthEnd("2026-01-31", 1)).toBe("2026-02-28");
  });

  it("brings up a season's sessions as far as the next one", () => {
    const season = ["2026-10-22", "2026-10-15", "2026-10-08", "2026-10-01"].map((date, index) =>
      session(4 - index, date),
    );
    const upTo = (today: string) => sessionsSoFar(season, today).map((session) => session.date);
    // Before the season, its first session alone.
    expect(upTo("2026-09-01")).toEqual(["2026-10-01"]);
    // On a session's own day it is still the next one; the midnight after brings up another.
    expect(upTo("2026-10-08")).toEqual(["2026-10-08", "2026-10-01"]);
    expect(upTo("2026-10-09")).toEqual(["2026-10-15", "2026-10-08", "2026-10-01"]);
    expect(upTo("2026-12-01")).toHaveLength(4);
  });

  it("puts two sessions of one day in the order of their numbers", () => {
    const [third, second, first] = [
      session(3, "2026-10-08"),
      session(2, "2026-10-08"),
      session(1, "2026-10-01"),
    ];
    const season = [third, second, first];
    expect(season.toSorted(asHeld)).toEqual([first, second, third]);
    expect(standing(season, "2026-10-08")).toEqual({ next: second, target: second });
    expect(sessionsSoFar(season, "2026-10-08")).toEqual([second, first]);
    expect(standing(season, "2026-10-09")).toEqual({ next: null, target: third });
  });

  it("takes a program's run from the season of its next session, else of its last", () => {
    const sessions = [
      session(1, "2027-03-04", "27-1"),
      session(2, "2026-10-01"),
      session(1, "2026-07-02"),
      session(9, "2026-06-11", "26-1"),
    ];
    // A later season is planned already, while this one is still under way.
    expect(currentRun(sessions, "2026-08-01")).toEqual({
      season: "26-2",
      sessions: 2,
      next: "2026-10-01",
    });
    expect(currentRun(sessions, "2026-10-02")).toEqual({
      season: "27-1",
      sessions: 1,
      next: "2027-03-04",
    });
    expect(currentRun(sessions.slice(1), "2026-10-02")).toEqual({
      season: "26-2",
      sessions: 2,
      next: null,
    });
    expect(currentRun([], "2026-10-02")).toEqual({ season: null, sessions: 0, next: null });
  });

  it("starts the calendar with the break before the term", () => {
    const summer = { name: "26-여름", year: 2026, term: "summer", startsOn: "2026-07-01" } as const;
    const autumn = { name: "26-2", year: 2026, term: "2", startsOn: "2026-09-01" } as const;
    const spring = { name: "26-1", year: 2026, term: "1", startsOn: "2026-03-01" } as const;
    expect(halfYearStart([autumn, summer, spring], autumn)).toBe("2026-07-01");
    expect(halfYearStart([autumn, summer, spring], summer)).toBe("2026-07-01");
    expect(halfYearStart([autumn, spring], autumn)).toBe("2026-09-01");
  });
});
