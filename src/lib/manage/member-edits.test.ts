import { describe, expect, it } from "vitest";

import {
  type MemberForm,
  memberProblem,
  memberSteps,
  type PositionChoice,
  positionsOf,
  removalText,
  replacedBy,
} from "./member-edits";

const before: MemberForm = {
  name: "홍길동",
  generation: "8",
  department: "컴퓨터학과",
  grade: "junior",
  pinned: false,
  positions: [{ title: "부회장", together: false }],
};
/** The form with these positions. */
const holding = (...titles: PositionChoice["title"][]): MemberForm => ({
  ...before,
  positions: titles.map((title) => ({ title, together: false })),
});

describe("memberSteps", () => {
  it("saves nothing when nothing changed", () => {
    expect(memberSteps("m", before, { ...before, name: " 홍길동 " })).toEqual([]);
  });

  it("sends a grade with whether it is pinned, and only the fields that changed", () => {
    expect(memberSteps("m", before, { ...before, grade: "senior", department: "" })).toEqual([
      {
        name: "members.update",
        args: {
          members: ["m"],
          set_department: "",
          set_grade: "senior",
          set_grade_pinned: false,
        },
      },
    ]);
  });

  it("gives the new position before the old one is taken", () => {
    expect(memberSteps("m", before, holding("회장"))).toEqual([
      { name: "positions.set", args: { member: "m", title: "president", keep_others: false } },
      { name: "positions.remove", args: { member: "m", title: "vice_president" } },
    ]);
    expect(memberSteps("m", before, holding(""))).toEqual([
      { name: "positions.remove", args: { member: "m", title: "vice_president" } },
    ]);
  });

  it("changes one of several positions and leaves the others", () => {
    const both = holding("부회장", "기획집행부장");
    expect(memberSteps("m", both, both)).toEqual([]);
    expect(memberSteps("m", both, holding("", "기획집행부장"))).toEqual([
      { name: "positions.remove", args: { member: "m", title: "vice_president" } },
    ]);
    expect(memberSteps("m", both, holding("회장", "회장"))).toEqual([
      { name: "positions.set", args: { member: "m", title: "president", keep_others: false } },
      { name: "positions.remove", args: { member: "m", title: "vice_president" } },
      { name: "positions.remove", args: { member: "m", title: "planning_lead" } },
    ]);
  });

  it("replaces nobody among a department's members", () => {
    const [step] = memberSteps("m", holding(""), holding("기획집행부원"));
    expect(step.args).toMatchObject({ title: "planning_member", keep_others: true });
  });
});

it("has a field for each position held, and an empty one without any", () => {
  const holders = ["부회장", "기획집행부장"].map((title) => ({
    title,
    member: { id: "m", name: "홍길동" },
  }));
  expect(positionsOf("m", holders)).toEqual(holding("부회장", "기획집행부장").positions);
  expect(positionsOf("n", holders)).toEqual(holding("").positions);
});

it("says who would give way", () => {
  const holders = [
    { title: "회장", member: { id: "a", name: "A" } },
    { title: "기획집행부원", member: { id: "b", name: "B" } },
  ];
  expect(replacedBy("m", "회장", holders)).toEqual([holders[0]]);
  expect(replacedBy("a", "회장", holders)).toEqual([]);
  expect(replacedBy("m", "기획집행부원", holders)).toEqual([]);
  expect(replacedBy("m", "", holders)).toEqual([]);
});

it("asks for a name and a generation's number", () => {
  expect(memberProblem(before)).toBeNull();
  expect(memberProblem({ ...before, name: " " })).toBe("이름을 입력해 주세요.");
  expect(memberProblem({ ...before, generation: "8기" })).toMatch(/숫자로/);
});

describe("removalText", () => {
  it("says what goes and what keeps only the name", () => {
    const text = removalText({
      members: [
        {
          deleted: { attendance: 19, point_entries: 0 },
          kept_as_name: { talks: 5, projects: 1 },
        },
      ],
    });
    expect(text).toBe(
      "계정, 학번, 프로필, 직책, 출결 19건이 함께 삭제됩니다. 프로젝트, 발표, 소식, AIKUTHON 기록 6건에는 이름만 남습니다.",
    );
  });
});
