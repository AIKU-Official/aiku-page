import { describe, expect, it } from "vitest";

import { isOb, needsPin } from "./grades";

describe("isOb", () => {
  it("covers both kinds of OB", () => {
    expect(["ob", "active_ob", "junior"].map(isOb)).toEqual([true, true, false]);
  });
});

describe("needsPin", () => {
  it("pins only a grade the OB rule would take away", () => {
    expect(needsPin("senior", 7, 9)).toBe(true);
    expect(needsPin("senior", 8, 9)).toBe(false);
    expect(needsPin("ob", 7, 9)).toBe(false);
    expect(needsPin("active_ob", 6, 9)).toBe(false);
  });
});
