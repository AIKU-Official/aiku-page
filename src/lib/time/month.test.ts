import { describe, expect, it } from "vitest";

import { addMonths, monthLabel, monthOf, monthDays } from "./month";

describe("a month of the calendar", () => {
  it("is six weeks from Monday, with the days beside the month", () => {
    const days = monthDays("2027-01");
    expect(days).toHaveLength(42);
    expect([days[0], days[4], days.at(-1)]).toEqual(["2026-12-28", "2027-01-01", "2027-02-07"]);
    // A month that begins on a Monday and is four weeks long.
    expect(monthDays("2027-02")[0]).toBe("2027-02-01");
    expect(monthDays("2027-05")).toContain("2027-05-31");
  });

  it("steps over the turn of a year", () => {
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect(addMonths("2027-01", -1)).toBe("2026-12");
    expect(monthLabel(monthOf("2027-01-14"))).toBe("2027년 1월");
  });
});
