import { describe, expect, it } from "vitest";

import {
  calendarDays,
  eventDays,
  eventHref,
  holidaysOf,
  lanesFor,
  stackedLines,
} from "./dashboard-calendar";
import type { StudioEvent } from "./types";

const event = (change: Partial<StudioEvent>): StudioEvent => ({
  id: "e",
  session: true,
  date: "2026-10-01",
  until: null,
  title: "12회",
  note: null,
  kind: "seminar",
  kindLabel: "Seminar",
  program: "seminar",
  season: "26-2",
  ...change,
});
const seminar = event({});
const aikuthon = event({ kind: "aikuthon", program: "aikuthon" });
const outing = event({ kind: "mt", program: "networkingday" });
const holiday = event({ kind: "holiday", program: null, until: "2026-10-03" });

describe("the Dashboard's calendar", () => {
  it("has Networking Day and Others only when something is in them", () => {
    const labels = (events: StudioEvent[]) =>
      lanesFor(["seminar", "senior-momentum"], events).map((lane) => lane.label);
    // The one Momentum a senior sees goes without its Senior.
    expect(labels([seminar, holiday])).toEqual(["Seminar", "Momentum", "학사일정", "공지"]);
    expect(labels([outing, aikuthon])).toEqual([
      "Seminar",
      "Momentum",
      "Networking Day",
      "Others",
      "학사일정",
      "공지",
    ]);
  });

  it("puts every entry in one lane", () => {
    const events = [seminar, aikuthon, outing, holiday];
    const lanes = lanesFor(["seminar"], events);
    expect(events.map((row) => lanes.filter((lane) => lane.holds(row)).length)).toEqual([
      1, 1, 1, 1,
    ]);
  });

  it("puts entries that share a day on lines of their own, and the rest on one", () => {
    const notice = (id: string, date: string, until: string | null = null) =>
      event({ id, kind: "notice", program: null, date, until });
    const stacked = stackedLines([
      notice("applications", "2026-12-30", "2027-01-05"),
      notice("papers", "2027-01-04"),
      notice("last day", "2027-01-05"),
      notice("interviews", "2027-01-06"),
    ]);
    expect([...stacked.lineOf]).toEqual([
      ["applications", 0],
      ["papers", 1],
      ["last day", 1],
      ["interviews", 0],
    ]);
    expect(stacked.lines).toBe(2);
    expect(stackedLines([]).lines).toBe(1);
  });

  it("runs over whole weeks, from the first entry to four months ahead or the last entry", () => {
    const days = calendarDays([seminar], "2026-11-13");
    expect(days[0].iso).toBe("2026-09-28");
    expect(days.length % 7).toBe(0);
    expect(days.some((day) => day.iso === "2027-03-31")).toBe(true);
    const far = calendarDays([event({ until: "2027-06-01" })], "2026-11-13");
    expect(far.some((day) => day.iso === "2027-06-01")).toBe(true);
  });

  it("colours every day of a public holiday", () => {
    expect([...holidaysOf([seminar, holiday])]).toEqual(["2026-10-01", "2026-10-02", "2026-10-03"]);
  });

  it("leads to a session in its program's list, to AIKUTHON's page, or nowhere", () => {
    expect(eventHref(seminar)).toBe("/dashboard/seminar?season=26-2#session-2026-10-01");
    expect(eventHref(aikuthon)).toBe("/aikuthon");
    expect(eventHref(outing)).toBeNull();
  });

  it("names the days of an entry over several", () => {
    expect(eventDays(seminar)).toBe("10월 1일 (목)");
    expect(eventDays(holiday)).toBe("10월 1일 (목) – 10월 3일 (토)");
  });
});
