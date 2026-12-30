import { describe, expect, it } from "vitest";

import { changedArgs, changeSteps, filledArgs } from "./args";

describe("a form as an operation's arguments", () => {
  it("gives an update only what is not as it was, emptied fields and lists included", () => {
    const before = { title: "MT", tags: ["CV", "NLP"], note: "뒤풀이", rank: null };
    expect(changedArgs(before, { ...before, tags: ["CV", "NLP"] })).toEqual({});
    expect(changedArgs(before, { ...before, tags: ["NLP", "CV"], note: "" })).toEqual({
      tags: ["NLP", "CV"],
      note: "",
    });
  });

  it("gives an add what is filled in; zero and false say something", () => {
    expect(
      filledArgs({ title: "MT", note: "", rank: null, tags: [], count: 0, overnight: false }),
    ).toEqual({ title: "MT", count: 0, overnight: false });
  });

  it("makes no step of no change", () => {
    expect(changeSteps("projects.update", { project: "p" }, {})).toEqual([]);
    expect(changeSteps("projects.update", { project: "p" }, { title: "새 이름" })).toEqual([
      { name: "projects.update", args: { project: "p", title: "새 이름" } },
    ]);
  });
});
