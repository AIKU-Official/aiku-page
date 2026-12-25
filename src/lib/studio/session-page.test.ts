import { describe, expect, it } from "vitest";

import { presentersWrite, talksOpen } from "./session-page";

const seminar = { date: "2026-12-03", number: 12, membersWrite: true };

describe("session page rules", () => {
  it("lets presenters write numbered sessions of the kinds members write", () => {
    expect(presentersWrite(seminar)).toBe(true);
    expect(presentersWrite({ ...seminar, number: null })).toBe(false); // OT
    expect(presentersWrite({ ...seminar, membersWrite: false })).toBe(false); // DeepIntoDeep
  });

  it("takes new talks until two weeks after the day", () => {
    expect(talksOpen(seminar, "2026-11-01")).toBe(true);
    expect(talksOpen(seminar, "2026-12-17")).toBe(true);
    expect(talksOpen(seminar, "2026-12-18")).toBe(false);
  });
});
