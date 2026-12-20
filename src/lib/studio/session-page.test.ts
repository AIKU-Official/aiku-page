import { describe, expect, it } from "vitest";

import { presentersWrite, resumeReview, reviewsOpen, talksOpen } from "./session-page";

const seminar = { date: "2026-12-03", number: 12, membersWrite: true };

describe("session page rules", () => {
  it("lets presenters write numbered sessions of the kinds members write", () => {
    expect(presentersWrite(seminar)).toBe(true);
    expect(presentersWrite({ ...seminar, number: null })).toBe(false); // OT
    expect(presentersWrite({ ...seminar, membersWrite: false })).toBe(false); // DeepIntoDeep
  });

  it("opens reviews on the session's day", () => {
    expect(reviewsOpen(seminar, "2026-12-02")).toBe(false);
    expect(reviewsOpen(seminar, "2026-12-03")).toBe(true);
    expect(reviewsOpen(seminar, "2027-05-01")).toBe(true);
    expect(reviewsOpen({ ...seminar, number: null }, "2026-12-03")).toBe(false);
  });

  it("takes new talks until two weeks after the day", () => {
    expect(talksOpen(seminar, "2026-11-01")).toBe(true);
    expect(talksOpen(seminar, "2026-12-17")).toBe(true);
    expect(talksOpen(seminar, "2026-12-18")).toBe(false);
  });
});

describe("resumeReview", () => {
  const saved = { body: "저장된 글", revision: 4, savedAt: "2026-12-03T10:00:00Z" };

  it("shows the saved review when this device kept nothing else", () => {
    expect(resumeReview(saved, null)).toEqual({
      text: "저장된 글",
      unsaved: false,
      conflict: false,
    });
    expect(resumeReview(saved, { body: "저장된 글", revision: 3 })).toEqual({
      text: "저장된 글",
      unsaved: false,
      conflict: false,
    });
  });

  it("carries on with text written here on the saved version", () => {
    expect(resumeReview(saved, { body: "저장된 글 더", revision: 4 })).toEqual({
      text: "저장된 글 더",
      unsaved: true,
      conflict: false,
    });
  });

  it("asks when another device saved after this text was written", () => {
    expect(resumeReview(saved, { body: "예전 글 더", revision: 2 })).toEqual({
      text: "예전 글 더",
      unsaved: true,
      conflict: true,
    });
  });

  it("starts the first review from what was kept", () => {
    expect(
      resumeReview({ body: "", revision: 0, savedAt: null }, { body: "처음", revision: 0 }),
    ).toEqual({
      text: "처음",
      unsaved: true,
      conflict: false,
    });
  });
});
