import { describe, expect, it } from "vitest";

import type { Recruitment } from "./phase";
import { goesWithRound, roundForm, roundProblem, roundSteps } from "./round-edits";

const round: Recruitment = {
  generation: 10,
  announcedFrom: "2027-02-20",
  recruitingStartDay: "2027-03-02",
  recruitingCloseDay: "2027-03-09",
  announcedUntil: "2027-03-20",
  recruitingFinalDay: null,
  applyUrl: "https://forms.gle/example",
};
const before = roundForm(round);

describe("a recruiting round being edited", () => {
  it("sends only what changed, by its generation", () => {
    expect(roundSteps(before, { ...before })).toEqual([]);
    expect(roundSteps(before, { ...before, recruiting_final_day: "2027-03-15" })).toEqual([
      { name: "recruitments.update", args: { generation: 10, recruiting_final_day: "2027-03-15" } },
    ]);
  });

  it("adds a new one with what is filled in", () => {
    const form = { ...before, announced_from: "", announced_until: "" };
    expect(roundSteps(null, form)).toEqual([
      {
        name: "recruitments.add",
        args: {
          generation: 10,
          recruiting_start_day: "2027-03-02",
          recruiting_close_day: "2027-03-09",
          apply_url: "https://forms.gle/example",
        },
      },
    ]);
  });

  it("asks for its generation, days and link, in that order", () => {
    const empty = roundForm(null);
    expect(roundProblem(empty)).toMatch(/^리크루팅할 기수를/);
    expect(roundProblem({ ...empty, generation: "10" })).toMatch(/^리크루팅 시작일과/);
    expect(roundProblem({ ...before, apply_url: " " })).toBe("지원서 링크를 입력해 주세요.");
    expect(roundProblem(before)).toBeNull();
  });

  it("names the officers whose posts end with it", () => {
    expect(goesWithRound({ removed: { officers: [] } })).toBe(
      "홈과 Contact의 안내도 함께 삭제됩니다.",
    );
    const officers = [{ generation: "10기", title: "회장" as const, member: { name: "홍길동" } }];
    expect(goesWithRound({ removed: { officers } })).toMatch(
      /지정된 직책도 해제됩니다: 10기 회장 홍길동\.$/,
    );
  });
});
