import { describe, expect, it } from "vitest";

import { changedRows, draftRows, nextRow, withoutTalk } from "./schedule-draft";

const schedule = {
  season: "27-1",
  tracks: ["CV", "NLP"],
  rows: [
    { number: 1, date: "2027-03-04", track: "CV", speakers: ["홍길동(7기)"], guests: ["손님"] },
    { number: 1, date: "2027-03-04", track: "NLP", speakers: ["김철수"] },
    { number: 2, date: "2027-03-11", note: "뒤풀이" },
  ],
  without_talk: {},
};

describe("a schedule being edited", () => {
  const before = draftRows(schedule);

  it("has one row a session, its presenters by track", () => {
    expect(before.map((row) => row.number)).toEqual([1, 2]);
    expect(before[0].people.CV).toEqual([
      { ref: "홍길동(7기)", name: "홍길동", guest: false },
      { ref: "손님", name: "손님", guest: true },
    ]);
  });

  it("sends nothing when nothing changed", () => {
    expect(changedRows(before, draftRows(schedule), schedule.tracks)).toEqual([]);
  });

  it("sends only what changed, a new session with its day", () => {
    const added = { ...nextRow(before), people: { CV: before[0].people.NLP } };
    expect(added).toMatchObject({ number: 3, date: "2027-03-18" });
    const after = [before[0], { ...before[1], note: "" }, added];
    expect(changedRows(before, after, schedule.tracks)).toEqual([
      { number: 2, note: "" },
      { number: 3, date: "2027-03-18" },
      { number: 3, track: "CV", speakers: ["김철수"] },
    ]);
  });

  it("empties a place, and leaves a deleted session out", () => {
    const after = [
      { ...before[0], people: { NLP: before[0].people.NLP } },
      { ...before[1], gone: true },
    ];
    expect(changedRows(before, after, schedule.tracks)).toEqual([
      { number: 1, track: "CV", speakers: [] },
    ]);
    expect(withoutTalk(["이영희(8기)", "김철수"], before, after)).toEqual(["이영희", "홍길동"]);
  });
});
