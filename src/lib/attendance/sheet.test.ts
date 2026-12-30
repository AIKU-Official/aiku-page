import { describe, expect, it } from "vitest";

import {
  byGeneration,
  countOf,
  latestIn,
  listedSessions,
  openingMarks,
  programsIn,
  type Sheet,
  type SheetSession,
  sessionToOpen,
  sheetNames,
  signature,
  takeArgs,
  toggled,
  upcomingOf,
} from "./sheet";

const none = { status: null, reason: "" };
const present = { status: "present", reason: "" } as const;
const excused = { status: "excused_absent", reason: "수업" } as const;

const sheet = (taken: boolean, marks: Sheet["marks"]): Sheet => ({
  session: "s1",
  taken,
  members: [],
  marks,
});

describe("openingMarks", () => {
  it("checks everyone on a new sheet, but keeps an excuse entered ahead", () => {
    expect(openingMarks(sheet(false, { a: none, b: excused }))).toEqual({ a: present, b: excused });
  });

  it("checks nobody before the day", () => {
    const marks = { a: none, b: excused };
    expect(openingMarks(sheet(false, marks), true)).toEqual(marks);
  });

  it("shows a saved sheet as it is, someone added since unmarked", () => {
    expect(openingMarks(sheet(true, { a: present, b: none }))).toEqual({ a: present, b: none });
  });
});

describe("toggled", () => {
  it("goes between came and did not", () => {
    expect(toggled(present, none)).toEqual({ status: "absent", reason: "" });
    expect(toggled({ status: "late", reason: "버스" }, none)).toEqual(present);
    expect(toggled(none, none)).toEqual(present);
  });

  it("before the day goes between expected and excused", () => {
    expect(toggled(none, none, true)).toEqual({ status: "excused_absent", reason: "" });
    expect(toggled(excused, none, true)).toEqual(none);
    expect(toggled(none, excused, true)).toEqual(excused);
  });

  it("gives an excuse back", () => {
    expect(toggled(toggled(excused, excused), excused)).toEqual(excused);
  });
});

describe("signature", () => {
  it("is the same for the same marks in any order, and tells a change", () => {
    const one = signature({ a: present, b: excused, c: none });
    expect(signature({ b: excused, a: present })).toBe(one);
    expect(signature({ a: present, b: { ...excused, reason: "시험" } })).not.toBe(one);
  });
});

describe("takeArgs", () => {
  it("lists everyone by status, and only the reasons that count", () => {
    const marks = {
      a: { status: "present", reason: "지난 사유" } as const,
      b: { status: "excused_absent", reason: " 수업, 시험 " } as const,
      c: none,
    };
    expect(takeArgs("s1", marks)).toEqual({
      session: "s1",
      present: ["a"],
      late: [],
      excused_late: [],
      absent: [],
      excused_absent: ["b"],
      reasons: ["b: 수업, 시험"],
    });
    expect(countOf(marks, null)).toBe(1);
  });
});

describe("sessionToOpen", () => {
  const session = (id: string, date: string, taken: boolean) =>
    ({ id, date, taken }) as SheetSession;

  it("is today's first untaken session, else the latest", () => {
    const today = [
      session("seminar", "2027-03-04", true),
      session("party", "2027-03-04", false),
      session("before", "2027-02-25", true),
    ];
    expect(sessionToOpen(today, "2027-03-04")?.id).toBe("party");
    expect(sessionToOpen(today, "2027-03-05")?.id).toBe("seminar");
    expect(sessionToOpen([], "2027-03-05")).toBeUndefined();
  });

  it("is not one still to come, which upcomingOf gives", () => {
    const next = { ...session("next", "2027-03-11", false), ahead: true };
    const sessions = [next, session("seminar", "2027-03-04", true)];
    expect(sessionToOpen(sessions, "2027-03-04")?.id).toBe("seminar");
    expect(upcomingOf(sessions, "2027-03-04")?.id).toBe("next");
    expect(upcomingOf([next, session("today", "2027-03-04", false)], "2027-03-04")?.id).toBe(
      "today",
    );
    expect(upcomingOf(sessions, "2027-03-12")).toBeUndefined();
  });
});

describe("listedSessions", () => {
  const session = (id: string, date: string, taken: boolean, counts: boolean) =>
    ({ id, date, taken, counts }) as SheetSession;

  it("leaves out what is over without a roll, unless its season counts points", () => {
    const sessions = [
      session("next", "2027-01-12", false, false),
      session("today", "2026-12-31", false, false),
      session("missed", "2026-12-30", false, true),
      session("saved", "2026-11-26", true, false),
      session("empty", "2026-11-19", false, false),
    ];
    expect(listedSessions(sessions, "2026-12-31").map(({ id }) => id)).toEqual([
      "next",
      "today",
      "missed",
      "saved",
    ]);
  });
});

describe("sheetNames", () => {
  it("names a program's session by the program and its number", () => {
    expect(sheetNames("Seminar", 17, "17회")).toEqual({ name: "17회", label: "Seminar 17회" });
  });

  it("keeps an event's own name, without the season", () => {
    expect(sheetNames("OT", null, "26-2 OT")).toEqual({ name: "OT", label: "OT" });
    expect(sheetNames("OT", null, "9기 OT").label).toBe("9기 OT");
  });
});

describe("the picker's steps", () => {
  const session = (id: string, season: string, program: string, order: number, group = program) =>
    ({ id, season, program, order, group }) as SheetSession;
  const sessions = [
    session("ot", "26-2", "OT", 5, "Networking Day"),
    session("mt", "26-2", "MT", 6, "Networking Day"),
    session("s17", "26-2", "Seminar", 1),
    session("s16", "26-2", "Seminar", 1),
    session("m7", "26-여름", "Senior Momentum", 3),
    session("s7", "26-여름", "Seminar", 1),
  ];

  it("lists a season's programs under their activity, once each, in the site's order", () => {
    expect(programsIn(sessions, "26-2")).toEqual([
      { group: "Seminar", programs: ["Seminar"] },
      { group: "Networking Day", programs: ["OT", "MT"] },
    ]);
  });

  it("keeps the program in another season, else opens that season's latest", () => {
    expect(latestIn(sessions, "26-여름", "Seminar")?.id).toBe("s7");
    expect(latestIn(sessions, "26-여름", "OT")?.id).toBe("m7");
  });

  it("opens what has been before what is to come, unless nothing has", () => {
    const next = { ...session("s18", "26-2", "Seminar", 1), ahead: true };
    expect(latestIn([next, ...sessions], "26-2", "Seminar")?.id).toBe("s17");
    expect(latestIn([next], "26-2", "Seminar")?.id).toBe("s18");
  });
});

describe("byGeneration", () => {
  it("calls the older generation first, each by name", () => {
    const member = (name: string, generation: number) => ({ id: name, name, generation });
    expect(
      byGeneration([member("홍", 8), member("김", 8), member("이", 7)]).map(
        ({ generation, people }) => [generation, people.map((person) => person.name).join()],
      ),
    ).toEqual([
      [7, "이"],
      [8, "김,홍"],
    ]);
  });
});
