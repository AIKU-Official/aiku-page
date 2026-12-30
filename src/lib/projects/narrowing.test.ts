import { describe, expect, it } from "vitest";

import { ALL_PROJECTS } from "./filter";
import { cardFromHash, countTags, matchesChoice, stepsDownTo } from "./narrowing";

const project = (id: string, period: string, awardRank: 1 | 2 | 3 | null, ...tags: string[]) => ({
  id,
  period,
  awardRank,
  tags,
});
const projects = [
  project("a", "26-2", 1, "NLP", "LLM"),
  project("b", "26-2", null, "Vision"),
  project("c", "26-여름", 2, "LLM"),
  project("d", "26-1", null),
];

describe("matchesChoice", () => {
  const ids = (choice: Partial<Parameters<typeof matchesChoice>[1]>) =>
    projects
      .filter((it) => matchesChoice(it, { season: ALL_PROJECTS, ranks: [], tags: [], ...choice }))
      .map(({ id }) => id)
      .join("");

  it("takes any of the chosen prizes and any of the chosen tags", () => {
    expect(ids({})).toBe("abcd");
    expect(ids({ ranks: [1, 2] })).toBe("ac");
    expect(ids({ tags: ["Vision", "LLM"] })).toBe("abc");
  });

  it("asks for the season, a prize and a tag together", () => {
    expect(ids({ season: "26-2", tags: ["LLM"] })).toBe("a");
    expect(ids({ ranks: [2], tags: ["NLP"] })).toBe("");
  });
});

describe("countTags", () => {
  it("puts the most used first, then by name", () => {
    expect(countTags(projects)).toEqual([
      ["LLM", 2],
      ["NLP", 1],
      ["Vision", 1],
    ]);
  });
});

describe("the full list", () => {
  it("opens down to the project the address names", () => {
    expect(stepsDownTo("#project-b", projects)).toBe(1);
    expect(stepsDownTo("#project-d", projects)).toBe(2);
    expect(stepsDownTo("#period-26-1", projects)).toBe(1);
  });

  it("knows a card's address from the others", () => {
    expect(cardFromHash("#project-b")).toBe("project-b");
    expect(cardFromHash("#projects")).toBeNull();
  });
});
