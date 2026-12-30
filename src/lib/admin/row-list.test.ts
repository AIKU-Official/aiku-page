import { describe, expect, it } from "vitest";

import { displayRows } from "./changes";
import { findRows, sameTarget } from "./row-list";

const rows = displayRows(
  "projects",
  [
    { id: "1", title: "Speech Model", tags: ["Audio"] },
    { id: "2", title: "월드 모델", tags: ["Vision", "RL"] },
  ],
  ["id"],
  [],
);
const found = (query: string) => findRows(rows, query).map(({ row }) => row.id);

describe("a table's rows", () => {
  it("are found by any value, a list's too, whatever the case", () => {
    expect(found(" speech ")).toEqual(["1"]);
    expect(found("rl")).toEqual(["2"]);
    expect(found("")).toEqual(["1", "2"]);
    expect(found("nothing")).toEqual([]);
  });

  it("are told apart by their key", () => {
    expect(sameTarget({ table: "projects", key: { id: "1" } }, rows[0].target)).toBe(true);
    expect(sameTarget({ table: "projects", key: { id: "1" } }, rows[1].target)).toBe(false);
    expect(sameTarget(null, rows[0].target)).toBe(false);
  });
});
