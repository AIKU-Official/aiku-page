import { describe, expect, it } from "vitest";

import { isOb, needsPin } from "./grades";

describe("isOb", () => {
  it("covers both kinds of OB", () => {
    expect(["ob", "active_ob", "junior"].map(isOb)).toEqual([true, true, false]);
  });
});

describe("needsPin", () => {
  it("pins only a grade the rule would take away", () => {
    expect(needsPin("junior", 9, 9)).toBe(false);
    expect(needsPin("junior", 8, 9)).toBe(true);
    // Added before its season has started, so ahead of the newest.
    expect(needsPin("junior", 10, 9)).toBe(false);
    expect(needsPin("senior", 7, 9)).toBe(true);
    expect(needsPin("senior", 8, 9)).toBe(false);
    expect(needsPin("ob", 7, 9)).toBe(false);
    expect(needsPin("active_ob", 6, 9)).toBe(false);
  });
});
