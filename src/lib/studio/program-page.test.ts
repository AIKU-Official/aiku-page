import { describe, expect, it } from "vitest";

import { programSeason, sessionToAdd } from "./program-page";
import type { ProgramSession } from "./types";

const session = (number: number, date: string, season: string, seasonOrder: number) =>
  ({
    id: `${season} ${number}`,
    number,
    title: `${number}회`,
    date,
    until: null,
    season,
    seasonOrder,
  }) as ProgramSession;

// Newest first, as they are read.
const sessions = [
  session(2, "2026-10-08", "26-2", 1),
  session(1, "2026-10-01", "26-2", 1),
  session(9, "2026-06-11", "26-1", 3),
];

describe("programSeason", () => {
  it("opens on the season of the next session, else of the last one", () => {
    const during = programSeason(sessions, null, "2026-10-01");
    expect(during).toMatchObject({ season: "26-2", older: "26-1", newer: undefined });
    expect(during.next?.number).toBe(1);
    expect(during.target).toBe(during.next);
    expect(during.sessions.map((row) => row.number)).toEqual([2, 1]);

    const after = programSeason(sessions, null, "2026-12-01");
    expect(after.next).toBeNull();
    expect(after).toMatchObject({ season: "26-2", target: { number: 2 } });
  });

  it("shows the season asked for in any form of its name, whichever the next session is in", () => {
    const shown = programSeason(sessions, "2026-1", "2026-10-01");
    expect(shown).toMatchObject({ season: "26-1", older: undefined, newer: "26-2" });
    expect(shown.next?.season).toBe("26-2");
  });

  it("puts a season with nothing in it yet in its place among the others", () => {
    expect(programSeason(sessions, "26-summer", "2026-10-01")).toMatchObject({
      season: "26-여름",
      older: "26-1",
      newer: "26-2",
      sessions: [],
    });
  });

  it("has no season without sessions, and passes over a name that is none", () => {
    expect(programSeason([], null, "2026-10-01")).toMatchObject({ season: "", target: null });
    expect(programSeason(sessions, "가을", "2026-10-01").season).toBe("26-2");
  });
});

describe("sessionToAdd", () => {
  it("goes on from the season's last session, a week later", () => {
    const shown = programSeason(sessions, "26-2", "2026-10-01");
    expect(sessionToAdd("seminar", shown)).toEqual({
      kind: "seminar",
      label: "Seminar",
      season: "26-2",
      number: 3,
      date: "2026-10-15",
    });
    expect(sessionToAdd("seminar", { season: "27-1", sessions: [] })).toMatchObject({
      number: undefined,
      date: undefined,
    });
  });
});
