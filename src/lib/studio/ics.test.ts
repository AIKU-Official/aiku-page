import { describe, expect, it } from "vitest";

import { buildCalendar } from "./ics";

const NOW = new Date("2027-01-02T03:04:05Z");
const entry = {
  id: "a1",
  title: "Seminar 12회",
  date: "2027-03-04",
  until: null,
  description: "",
  url: null,
};

describe("buildCalendar", () => {
  it("writes a whole-day entry that ends the day after its last", () => {
    const text = buildCalendar([entry, { ...entry, id: "a2", until: "2027-03-31" }], NOW);
    expect(text).toContain("UID:a1@aiku.kr\r\nDTSTAMP:20270102T030405Z\r\n");
    expect(text).toContain("DTSTART;VALUE=DATE:20270304\r\nDTEND;VALUE=DATE:20270305\r\n");
    expect(text).toContain("DTEND;VALUE=DATE:20270401\r\n");
    expect(text.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(text.endsWith("END:VCALENDAR\r\n")).toBe(true);
  });

  it("escapes what the format reserves", () => {
    const text = buildCalendar(
      [{ ...entry, title: "A, B; C\\D", description: "첫 줄\n둘째" }],
      NOW,
    );
    expect(text).toContain("SUMMARY:A\\, B\\; C\\\\D\r\n");
    expect(text).toContain("DESCRIPTION:첫 줄\\n둘째\r\n");
  });

  it("folds long lines at 75 bytes without cutting a character", () => {
    const title = "가나다라마바사아자차카타파하".repeat(6);
    const text = buildCalendar([{ ...entry, title }], NOW);
    for (const line of text.split("\r\n")) {
      expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    }
    expect(text.replaceAll("\r\n ", "")).toContain(`SUMMARY:${title}\r\n`);
  });
});
