import { describe, expect, it } from "vitest";

import { buildCalendar, calendarEntries } from "./ics";
import type { StudioEvent } from "./types";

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

describe("calendarEntries", () => {
  const event = (id: string, change: Partial<StudioEvent>): StudioEvent => ({
    id,
    session: true,
    date: "2027-03-04",
    until: null,
    title: "12회",
    note: null,
    kind: "seminar",
    kindLabel: "Seminar",
    program: "seminar",
    season: "27-1",
    ...change,
  });
  const origin = "https://aiku.kr";

  it("names a program's sessions, links those that open and leaves public holidays out", () => {
    const entries = calendarEntries(
      [
        event("a", {}),
        event("b", { kind: "deepintodeep", title: "3회" }),
        event("c", { kind: "ot", title: "27-1 OT" }),
        event("d", { kind: "holiday", title: "삼일절" }),
      ],
      { grade: "junior", talks: new Map(), origin },
    );
    expect(entries.map(({ title, url }) => [title, url])).toEqual([
      ["Seminar 12회", "https://aiku.kr/dashboard/seminar/a"],
      ["DeepIntoDeep 3회", null],
      ["27-1 OT", null],
    ]);
  });

  it("marks the member's own talks, with or without a title yet", () => {
    const [titled, untitled] = calendarEntries([event("a", { note: "뒤풀이" }), event("b", {})], {
      grade: "senior",
      talks: new Map([
        ["a", "Attention"],
        ["b", ""],
      ]),
      origin,
    });
    expect(titled).toMatchObject({
      title: "Seminar 12회 (내 발표)",
      description: "내 발표: Attention\n뒤풀이",
    });
    expect(untitled).toMatchObject({ title: "Seminar 12회 (내 발표)", description: "" });
  });
});
