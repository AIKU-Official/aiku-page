import { describe, expect, it } from "vitest";

import {
  phraseMatches,
  readTransition,
  standingOf,
  type Transition,
  type TransitionStep,
} from "./transition";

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
