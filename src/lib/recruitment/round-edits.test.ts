import { describe, expect, it } from "vitest";

import type { Recruitment } from "./phase";
import { goesWithRound, roundForm, roundProblem, roundSteps } from "./round-edits";

const round: Recruitment = {
  generation: 10,
  announcedFrom: "2027-02-20",
  opensOn: "2027-03-02",
  closesOn: "2027-03-09",
  announcedUntil: "2027-03-20",
  resultsOn: null,
  applyUrl: "https://forms.gle/example",
};
const before = roundForm(round);

describe("a recruiting round being edited", () => {
  it("sends only what changed, by its generation", () => {
    expect(roundSteps(before, { ...before })).toEqual([]);
    expect(roundSteps(before, { ...before, results_on: "2027-03-15" })).toEqual([
      { name: "recruitments.update", args: { generation: 10, results_on: "2027-03-15" } },
    ]);
  });

  it("adds a new one with what is filled in", () => {
    const form = { ...before, announced_from: "", announced_until: "" };
    expect(roundSteps(null, form)).toEqual([
      {
        name: "recruitments.add",
        args: {
          generation: 10,
          opens_on: "2027-03-02",
          closes_on: "2027-03-09",
          apply_url: "https://forms.gle/example",
        },
      },
    ]);
  });

  it("asks for its generation, days and link, in that order", () => {
    const empty = roundForm(null);
    expect(roundProblem(empty)).toMatch(/^리크루팅할 기수를/);
    expect(roundProblem({ ...empty, generation: "10" })).toMatch(/^지원 시작일과/);
    expect(roundProblem({ ...before, apply_url: " " })).toBe("지원서 링크를 입력해 주세요.");
    expect(roundProblem(before)).toBeNull();
  });

  it("names the officers whose posts end with it", () => {
    expect(goesWithRound(10, { removed: { officers: [] } })).toBe(
      "홈과 Contact의 안내도 함께 삭제됩니다.",
    );
    const officers = [{ title: "회장", member: { name: "홍길동" } }];
    expect(goesWithRound(10, { removed: { officers } })).toMatch(
      /지정된 10기 직책도 해제됩니다: 회장 홍길동\.$/,
    );
  });
});
