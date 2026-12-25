import { describe, expect, it } from "vitest";

import { formatNewsDate, knownDate } from "./format-date";

describe("formatNewsDate", () => {
  it("formats ISO dates with dots", () => {
    expect(formatNewsDate("2026-09-26")).toBe("2026.09.26");
    expect(formatNewsDate("2026-09")).toBe("2026.09");
    expect(formatNewsDate("2026")).toBe("2026");
  });

  it("returns an empty string when there is no date", () => {
    expect(formatNewsDate(null)).toBe("");
    expect(formatNewsDate("  ")).toBe("");
  });
});

describe("knownDate", () => {
  it("keeps only the part of the date that is known", () => {
    expect(knownDate("2024-10-19", "day")).toBe("2024-10-19");
    expect(knownDate("2024-10-01", "month")).toBe("2024-10");
    expect(knownDate("2024-01-01", "year")).toBe("2024");
    expect(knownDate(null, "day")).toBeNull();
  });
});
