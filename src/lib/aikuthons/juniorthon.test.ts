import { describe, expect, it } from "vitest";

import {
  answerLabel,
  answersOf,
  applicationProblem,
  applyStep,
  type JuniorthonDraft,
  juniorthonDraft,
  NO_ANSWERS,
  ownApplication,
  type StoredApplication,
  teamSteps,
  teamsProblem,
  unplaced,
} from "./juniorthon";

const application = (member_id: string, name: string): StoredApplication => ({
  member_id,
  name,
  generation: 9,
  school_year: 2,
  major: "ai",
  study: "course",
  contests: "none",
  skill: 4.67,
  applied_at: "2027-01-02T00:00:00Z",
});

const person = (ref: string, name: string) => ({ ref, name, guest: false });

const draft = (teams: string[][], revealed = false): JuniorthonDraft => ({
  applications: [application("a", "가"), application("b", "나"), application("c", "다")],
  teams: teams.map((refs, i) => ({ key: `k${i}`, people: refs.map((ref) => person(ref, ref)) })),
  revealed,
});

describe("applications", () => {
  it("asks for the first answer left out, in its own words", () => {
    expect(applicationProblem(NO_ANSWERS)).toBe("학년을 선택해 주세요.");
    expect(
      applicationProblem({ ...NO_ANSWERS, school_year: "1", major: "ai", study: "none" }),
    ).toBe("데이터톤·Kaggle 참가를 선택해 주세요.");
    expect(applicationProblem(answersOf(application("a", "가")))).toBeNull();
  });

  it("says an answer in words", () => {
    expect(answerLabel("school_year", 4)).toBe("4학년 이상");
    expect(answerLabel("contests", "many")).toBe("2회 이상");
    expect(answerLabel("major", "unknown")).toBe("unknown");
  });

  it("sends the answers as aikuthons.apply takes them", () => {
    expect(applyStep("16", answersOf(application("a", "가")))).toEqual({
      name: "aikuthons.apply",
      args: { aikuthon: "16", school_year: 2, major: "ai", study: "course", contests: "none" },
    });
  });

  it("finds the member's own application in either kind of answer", () => {
    const mine = application("a", "가");
    const base = { aikuthon: { id: "x", name: "x" }, teams: [], teams_revealed: false };
    expect(ownApplication({ ...base, mine }, "a")).toBe(mine);
    expect(ownApplication({ ...base, mine: null }, "a")).toBeNull();
    expect(ownApplication({ ...base, count: 1, applications: [mine] }, "a")).toBe(mine);
    expect(ownApplication({ ...base, count: 1, applications: [mine] }, "b")).toBeNull();
  });
});

describe("teams", () => {
  it("are read from the answer, each member by their id", () => {
    const read = juniorthonDraft({
      aikuthon: { id: "x", name: "x" },
      count: 0,
      applications: [],
      teams: [{ number: 1, members: [{ name: "가", member_id: "a" }] }],
      teams_revealed: true,
    });
    expect(read.teams).toEqual([{ key: "team-1", people: [person("a", "가")] }]);
    expect(read.revealed).toBe(true);
  });

  it("say who is on no team", () => {
    expect(unplaced(draft([["a", "b"]])).map((one) => one.name)).toEqual(["다"]);
  });

  it("refuse someone on two teams, and revealing none", () => {
    expect(teamsProblem(draft([["a", "b"], ["b"]]))).toBe("b가 두 팀 이상에 들어 있습니다.");
    expect(teamsProblem(draft([[]], true))).toBe(
      "공개할 팀이 없습니다. 팀을 구성한 후 공개해 주세요.",
    );
    expect(teamsProblem(draft([["a", "b"]], true))).toBeNull();
  });

  it("save only what changed, the teams before revealing them", () => {
    const before = draft([["a", "b"]]);
    expect(teamSteps("x", before, before)).toEqual([]);
    expect(teamSteps("x", before, draft([["a", "b"], []]))).toEqual([]);
    expect(teamSteps("x", before, draft([["a", "b", "c"]], true))).toEqual([
      { name: "aikuthons.teams_set", args: { aikuthon: "x", teams: [["a", "b", "c"]] } },
      { name: "aikuthons.reveal", args: { aikuthon: "x", part: "teams" } },
    ]);
    expect(teamSteps("x", draft([["a"]], true), draft([["a"]]))).toEqual([
      { name: "aikuthons.reveal", args: { aikuthon: "x", part: "teams", hide: true } },
    ]);
    expect(teamSteps("x", before, draft([]))).toEqual([
      { name: "aikuthons.teams_set", args: { aikuthon: "x", teams: [] } },
    ]);
  });
});
