import { describe, expect, it } from "vitest";

import { draftRows } from "./schedule-draft";
import type { EditableSession, Schedule } from "./session-edits";
import {
  addPresentedSession,
  addSessions,
  changeSession,
  goesWithSessions,
  presenterRows,
  scheduleProblem,
  scheduleSteps,
  seasonAdded,
  sessionForm,
  sessionProblem,
  stillWithoutTalk,
} from "./session-form";

const seminar: EditableSession = {
  id: "s",
  kind: "seminar",
  title: "3회",
  number: 3,
  date: "2027-03-18",
  until: null,
  note: null,
  season: "27-1",
};
const party: EditableSession = {
  ...seminar,
  kind: "networkingday",
  title: "개강총회",
  number: null,
};
const hong = { ref: "m1", name: "홍길동", guest: false };

describe("a session being edited", () => {
  const form = sessionForm(seminar, {});

  it("sends nothing when nothing changed", () => {
    expect(changeSession(seminar, form, [], null)).toEqual([]);
    expect(changeSession(party, sessionForm(party, {}), [], null)).toEqual([]);
  });

  it("changes a number where it has one, else its name, kind and last day", () => {
    expect(changeSession(seminar, { ...form, number: "4", title: "가" }, [], null)).toEqual([
      { name: "sessions.update", args: { session: "s", new_number: 4 } },
    ]);
    const renamed = { ...sessionForm(party, {}), title: "종강총회", until: "2027-03-19" };
    expect(changeSession(party, renamed, [], null)).toEqual([
      {
        name: "sessions.update",
        args: { session: "s", title: "종강총회", ends_on: "2027-03-19" },
      },
    ]);
  });

  it("names presenters by the number it has, moves those after it, then changes its own", () => {
    const next = { ...form, number: "5", date: "2027-03-25", following: true };
    const rows = presenterRows({ number: 3, date: seminar.date }, {}, { "": [hong] }, []);
    expect(changeSession(seminar, next, rows, [3, 4])).toEqual([
      {
        name: "schedule.set",
        args: { season: "27-1", kind: "seminar", rows: [{ number: 3, speakers: ["m1"] }] },
      },
      {
        name: "sessions.update",
        args: { season: "27-1", kind: "seminar", numbers: [3, 4], shift_days: 7 },
      },
      { name: "sessions.update", args: { session: "s", new_number: 5 } },
    ]);
    expect(changeSession(seminar, { ...next, number: "3" }, [], null)).toEqual([
      { name: "sessions.update", args: { session: "s", date: "2027-03-25" } },
    ]);
  });

  it("adds numbered ones by week, and any other by its name", () => {
    const start = sessionForm(null, { kind: "seminar", date: "2027-03-25" });
    expect(addSessions({ ...start, weeks: "3", note: " 뒤풀이 " }, 4).args).toEqual({
      kind: "seminar",
      from: "2027-03-25",
      weeks: 3,
      start_number: 4,
      note: "뒤풀이",
    });
    expect(addSessions({ ...start, kind: "mt", title: "MT", until: "2027-03-26" }, null)).toEqual({
      name: "sessions.add",
      args: { kind: "mt", dates: ["2027-03-25"], title: "MT", ends_on: "2027-03-26" },
    });
    const rows = presenterRows({ number: 4, date: start.date }, {}, { "": [hong] }, []);
    expect(addPresentedSession(start, 4, "27-1", rows).args).toEqual({
      season: "27-1",
      kind: "seminar",
      rows: [
        { number: 4, date: "2027-03-25" },
        { number: 4, speakers: ["m1"] },
      ],
    });
  });

  it("knows the season new ones went to: the run's, not the day's", () => {
    expect(seasonAdded({ sessions: [{ run_season: "26-2", season: "26-여름" }] })).toBe("26-2");
    expect(seasonAdded({ sessions: [{ run_season: null, season: "27-1" }] })).toBe("27-1");
    expect(seasonAdded({ season: "27-1" })).toBe("27-1");
  });

  it("says what is missing", () => {
    const numbered = { numbered: true, isNew: false };
    expect(sessionProblem(sessionForm(null, {}), { numbered: false, isNew: true })).toBe(
      "종류를 선택해 주세요.",
    );
    const added = { numbered: true, isNew: true };
    for (const number of ["0", "-3", "1.5"]) {
      const refused = "회차는 1 이상의 정수로 입력해 주세요.";
      expect(sessionProblem({ ...form, number }, numbered)).toBe(refused);
      expect(sessionProblem({ ...form, number }, added)).toBe(refused);
    }
    // A new one without a number takes the next; one that exists has to have its own.
    expect(sessionProblem({ ...form, number: "" }, added)).toBeNull();
    expect(sessionProblem({ ...form, number: "" }, numbered)).toMatch(/^회차는/);
    for (const weeks of ["", "1", "2.5", "53"]) {
      expect(sessionProblem({ ...form, weeks }, added)).toBe(
        "추가할 회차 수는 2에서 52 사이의 정수로 입력해 주세요.",
      );
    }
    expect(sessionProblem({ ...form, weeks: "52" }, added)).toBeNull();
    expect(
      sessionProblem(
        { ...sessionForm(party, {}), until: party.date },
        { numbered: false, isNew: false },
      ),
    ).toMatch(/^종료일은 시작일 이후여야 합니다/);
  });

  it("says what is deleted with it", () => {
    expect(goesWithSessions({ with_them: { talks: 2, attendance: 0, talk_files: 1 } })).toBe(
      "발표 2개, 발표자료 1개도 함께 삭제됩니다.",
    );
    expect(goesWithSessions({ with_them: { talks: 0, attendance: 0, talk_files: 0 } })).toBe(
      "함께 삭제되는 기록은 없습니다.",
    );
  });
});

describe("a season's schedule being edited", () => {
  const stored: Schedule = {
    season: "27-1",
    tracks: [],
    rows: [
      { number: 1, date: "2027-03-04", speakers: ["홍길동"] },
      { number: 2, date: "2027-03-11", speakers: ["김철수"] },
    ],
    without_talk: { senior: ["이영희"], junior: ["박민수"] },
  };
  const of = { season: "27-1", kind: "seminar" };
  const [first, second] = draftRows(stored);

  it("moves talks before it deletes the sessions they were in", () => {
    const rows = [
      { ...first, people: second.people },
      { ...second, gone: true },
    ];
    expect(scheduleSteps(of, stored, rows, [])).toEqual([
      { name: "schedule.set", args: { ...of, rows: [{ number: 1, speakers: ["김철수"] }] } },
      { name: "sessions.remove", args: { ...of, numbers: [2] } },
    ]);
    expect(scheduleSteps(of, stored, draftRows(stored), [])).toEqual([]);
  });

  it("asks for a day, but not of a session to be deleted", () => {
    const undated = { ...second, date: "" };
    expect(scheduleProblem(stored, [first, undated], [])).toBe("2회의 날짜를 선택해 주세요.");
    expect(scheduleProblem(stored, [first, { ...undated, gone: true }], [])).toBeNull();
  });

  it("keeps a track while somebody presents in it", () => {
    const tracked: Schedule = {
      ...stored,
      tracks: ["CV", "NLP"],
      rows: [
        { number: 1, date: "2027-03-04", track: "CV", speakers: ["홍길동"] },
        { number: 1, date: "2027-03-04", track: "NLP" },
      ],
    };
    const rows = draftRows(tracked);
    expect(scheduleProblem(tracked, rows, ["cv"])).toBeNull();
    expect(scheduleProblem(tracked, rows, ["CV", "RL"])).toBeNull();
    expect(scheduleProblem(tracked, rows, [])).toMatch(
      /^발표자가 있는 트랙은 제거할 수 없습니다: CV\./,
    );
  });

  it("lists those left without a talk by grade, one taken off once", () => {
    const rows = [first, { ...second, people: {} }];
    expect(stillWithoutTalk(stored, rows, null)).toEqual([
      { name: "senior", people: ["이영희", "김철수"] },
      { name: "junior", people: ["박민수"] },
    ]);
    expect(stillWithoutTalk(stored, rows, "junior")).toEqual([
      { name: "junior", people: ["박민수", "김철수"] },
    ]);
  });
});
