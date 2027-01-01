import { describe, expect, it } from "vitest";

import {
  newMembersText,
  offeredDates,
  openingDates,
  phraseMatches,
  type PlannedProgram,
  readNewMembers,
  readTransition,
  sessionSteps,
  standingOf,
  type Transition,
  type TransitionStep,
} from "./transition";

const seminar: PlannedProgram = {
  kind: "seminar",
  label: "Seminar",
  dates: [],
  draft: ["2027-01-14", "2027-01-21"],
  registered: 0,
  carried_out: false,
};

describe("the transition's answer", () => {
  it("is null while no generation is recruited", () => {
    expect(readTransition({ generation: null, generation_number: null })).toBeNull();
  });
});

describe("how it stands", () => {
  const step = (
    phase: TransitionStep["phase"],
    label: string,
    state: TransitionStep["state"],
    day: string | null = null,
  ) => ({
    code: label,
    phase,
    label,
    state,
    detail: "",
    day,
  });
  const transition = {
    generation_number: 9,
    days: { shared_rights_day: null, handover_day: "2027-01-09", season_start_day: "2027-01-12" },
    steps: [
      step("prepare", "임원 지정", "done"),
      step("prepare", "활동 OB 지정", "todo"),
      step("run", "9기 생성", "todo"),
      step("day", "권한 이전", "waiting", "2027-01-09"),
    ],
  } as Transition;

  it("counts the steps, and names what is to be prepared and what comes next", () => {
    expect(standingOf(transition)).toEqual({
      state: "9기 전환 4단계 중 1단계 완료",
      open: ["활동 OB 지정"],
      next: { label: "권한 이전", day: "2027-01-09" },
      undated: false,
    });
  });

  it("is over when every step is done", () => {
    const over = transition.steps.map((one) => ({ ...one, state: "done" as const }));
    expect(standingOf({ ...transition, steps: over })).toMatchObject({
      state: "9기 전환 완료",
      open: [],
      next: null,
    });
  });
});

describe("the phrase typed before the run", () => {
  it("does not mind spaces, and nothing else passes", () => {
    expect(phraseMatches(" 9기전환 ", "9기 전환")).toBe(true);
    expect(phraseMatches("9기", "9기 전환")).toBe(false);
    expect(phraseMatches("", "9기 전환")).toBe(false);
  });
});

describe("the new members as text", () => {
  it("reads a person a line, typed or copied from a spreadsheet", () => {
    expect(readNewMembers("홍길동, 컴퓨터학과\n\n 김철수\t통계학과 \n이영희\n")).toEqual([
      { name: "홍길동", department: "컴퓨터학과" },
      { name: "김철수", department: "통계학과" },
      { name: "이영희", department: "" },
    ]);
  });

  it("keeps a department without a name, which the database refuses by its line", () => {
    expect(readNewMembers(", 통계학과")).toEqual([{ name: "", department: "통계학과" }]);
  });

  it("writes them back the same", () => {
    const text = "홍길동, 컴퓨터학과\n이영희";
    expect(
      newMembersText(readNewMembers(text).map((row) => ({ ...row, carried_out: false }))),
    ).toBe(text);
  });
});

describe("the days of the sessions", () => {
  it("opens with the draft until a plan is kept", () => {
    expect(openingDates(seminar)).toEqual(seminar.draft);
    expect(openingDates({ ...seminar, dates: ["2027-01-15"] })).toEqual(["2027-01-15"]);
  });

  it("offers the draft's days beside those chosen, each once and in order", () => {
    expect(offeredDates(seminar, ["2027-01-18", "2027-01-14"])).toEqual([
      "2027-01-14",
      "2027-01-18",
      "2027-01-21",
    ]);
  });

  it("saves only the programs that change", () => {
    const kept = { ...seminar, kind: "momentum", dates: ["2027-01-14"] };
    expect(
      sessionSteps([seminar, kept], {
        seminar: ["2027-01-21", "2027-01-14"],
        momentum: ["2027-01-14"],
      }),
    ).toEqual([
      {
        name: "transition.sessions_set",
        args: { kind: "seminar", dates: ["2027-01-14", "2027-01-21"] },
      },
    ]);
  });
});
