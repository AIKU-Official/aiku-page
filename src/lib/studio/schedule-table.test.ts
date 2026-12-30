import { describe, expect, it } from "vitest";

import { nameSlot, openingRow, presenterColumns, presentersOf } from "./schedule-table";
import type { ProgramSession, ProgramTrack } from "./types";

const cv: ProgramTrack = { id: "a", label: "CV", name: "Computer Vision" };
const nlp: ProgramTrack = { id: "b", label: "NLP", name: "Natural Language Processing" };

const session = (
  date: string,
  talks: { names: string[]; track?: ProgramTrack }[] = [],
  tracks: ProgramTrack[] = [],
) =>
  ({
    id: date,
    date,
    until: null,
    tracks,
    talks: talks.map(({ names, track = null }, index) => ({
      id: `${date} ${index}`,
      track,
      speakers: names.map((name) => ({ name, role: "member", member: null })),
    })),
  }) as unknown as ProgramSession;

describe("the schedule's table", () => {
  it("has one column of presenters, as wide as the session with the most", () => {
    const rows = [
      session("2026-10-01", [{ names: ["홍길동"] }, { names: ["김철수", "이영희"] }]),
      session("2026-10-08"),
    ];
    expect(presenterColumns(rows)).toMatchObject([{ label: "발표자", slots: 3 }]);
  });

  it("tells namesakes of one talk apart", () => {
    const { talks } = session("2026-10-01", [{ names: ["홍길동", "홍길동"] }]);
    expect(new Set(presentersOf(talks).map(({ key }) => key)).size).toBe(2);
  });

  it("has a column for each track of the run, with that track's talks", () => {
    const row = session(
      "2026-10-01",
      [
        { names: ["홍길동"], track: nlp },
        { names: ["김철수"], track: nlp },
      ],
      [cv, nlp],
    );
    const columns = presenterColumns([row]);
    // A track without a talk keeps its place.
    expect(columns).toMatchObject([
      { label: "CV", title: "Computer Vision", slots: 1 },
      { label: "NLP", slots: 2 },
    ]);
    expect(columns.map((column) => column.talksOf(row).length)).toEqual([0, 2]);
  });

  it("gives every name the room of the season's longest", () => {
    expect(nameSlot([session("2026-10-01")])).toBeCloseTo(2.7);
    expect(nameSlot([session("2026-10-01", [{ names: ["홍길동", "남궁길동"] }])])).toBeCloseTo(3.6);
  });

  it("opens on the next session, or on the last once the season is over", () => {
    const rows = [session("2026-10-01"), session("2026-10-08")];
    expect(openingRow(rows, rows[0], "2026-09-30")).toBe(rows[0]);
    expect(openingRow(rows, null, "2026-10-09")).toBe(rows[1]);
    // The next one is in another season, and this one is not over: its first rows.
    expect(openingRow(rows, session("2026-09-01"), "2026-08-01")).toBeUndefined();
    expect(openingRow([], null, "2026-10-09")).toBeUndefined();
  });
});
