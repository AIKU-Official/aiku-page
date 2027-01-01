import { describe, expect, it } from "vitest";

import { transitionCountdown } from "./countdown";

const days = {
  shared_rights_day: "2026-12-14",
  handover_day: "2027-01-09",
  season_start_day: "2027-01-12",
};

describe("transitionCountdown", () => {
  it("counts to each day in turn", () => {
    expect(transitionCountdown(days, "2026-12-10")).toEqual({
      to: "shared_rights_day",
      days: 4,
      passed: 0,
    });
    expect(transitionCountdown(days, "2026-12-27")).toEqual({
      to: "handover_day",
      days: 13,
      passed: 0.25,
    });
    expect(transitionCountdown(days, "2027-01-09")).toEqual({
      to: "handover_day",
      days: 0,
      passed: 0.5,
    });
    expect(transitionCountdown(days, "2027-01-10")).toMatchObject({
      to: "season_start_day",
      days: 2,
    });
  });

  it("is over after the last of them", () => {
    expect(transitionCountdown(days, "2027-01-12")).toEqual({
      to: "season_start_day",
      days: 0,
      passed: 1,
    });
    expect(transitionCountdown(days, "2027-01-13")).toEqual({ to: null, days: 0, passed: 1 });
  });

  it("has nothing to count to without a handover day", () => {
    expect(transitionCountdown({ ...days, handover_day: null }, "2027-01-01")).toBeNull();
  });
});
