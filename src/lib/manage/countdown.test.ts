import { describe, expect, it } from "vitest";

import { handoverCountdown } from "./countdown";

const days = { sharedRightsDay: "2026-12-14", handoverDay: "2027-01-09" };

describe("handoverCountdown", () => {
  it("counts to the shared rights first, then to the handover", () => {
    expect(handoverCountdown(days, "2026-12-10")).toEqual({
      to: "shared_rights_day",
      days: 4,
      passed: 0,
    });
    expect(handoverCountdown(days, "2026-12-14")).toEqual({
      to: "handover_day",
      days: 26,
      passed: 0,
    });
    expect(handoverCountdown(days, "2026-12-27")).toEqual({
      to: "handover_day",
      days: 13,
      passed: 0.5,
    });
  });

  it("ends on the day, and stays there on a page left open", () => {
    const over = { to: "handover_day", days: 0, passed: 1 };
    expect(handoverCountdown(days, "2027-01-09")).toEqual(over);
    expect(handoverCountdown(days, "2027-01-10")).toEqual(over);
  });

  it("has nothing to count to without a handover day", () => {
    expect(handoverCountdown({ ...days, handoverDay: null }, "2027-01-01")).toBeNull();
  });
});
