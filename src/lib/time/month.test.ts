import { describe, expect, it } from "vitest";

import { addMonths, monthLabel, monthOf, monthWeeks } from "./month";

describe("a month of the calendar", () => {
  it("is laid out in weeks from Monday, empty outside the month", () => {
    const weeks = monthWeeks("2027-01");
    expect(weeks).toHaveLength(5);
    expect(weeks[0]).toEqual([null, null, null, null, "2027-01-01", "2027-01-02", "2027-01-03"]);
    expect(weeks.at(-1)?.at(-1)).toBe("2027-01-31");
    expect(monthWeeks("2027-02")).toHaveLength(4);
    expect(monthWeeks("2027-05")).toHaveLength(6);
  });

  it("steps over the turn of a year", () => {
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect(addMonths("2027-01", -1)).toBe("2026-12");
    expect(monthLabel(monthOf("2027-01-14"))).toBe("2027년 1월");
  });
});
