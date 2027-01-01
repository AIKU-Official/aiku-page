import { describe, expect, it } from "vitest";

import { meetingDays, type Meetings, meetingsOf, meetingSteps, throughYear } from "./meetings";

const row = (kind: string, in_vacation: boolean, weekday: number, from: string, to: string) => ({
  kind,
  in_vacation,
  weekday,
  starts_at: `${from}:00`,
  ends_at: `${to}:00`,
});
const meetings = meetingsOf([
  row("deepintodeep", true, 4, "16:00", "18:00"),
  row("deepintodeep", true, 2, "16:00", "18:00"),
  row("momentum", true, 4, "17:00", "18:00"),
  row("momentum", false, 2, "19:00", "20:00"),
  row("seminar", true, 4, "19:00", "21:00"),
  row("seminar", false, 4, "19:00", "21:00"),
]);

describe("when a program meets", () => {
  it("gathers the weekdays of a period in order", () => {
    expect(meetings.deepintodeep).toEqual({
      vacation: { days: [2, 4], from: "16:00", to: "18:00" },
    });
  });

  it("is said once where the year is alike, and of each period where it is not", () => {
    expect(throughYear(meetings.seminar, meetingDays)).toBe("매주 목요일");
    expect(throughYear(meetings.deepintodeep, meetingDays)).toBe("매주 화요일과 목요일");
    expect(throughYear(meetings.momentum, meetingDays)).toBe(
      "방학 중 매주 목요일, 학기 중 매주 화요일",
    );
    expect(throughYear(undefined, meetingDays)).toBe("");
  });
});

describe("saving when the programs meet", () => {
  const change = (kind: string, period: "vacation" | "term", days: number[]): Meetings => ({
    ...meetings,
    [kind]: { ...meetings[kind], [period]: { days, from: "18:00", to: "20:00" } },
  });

  it("sends what changed, and nothing where nothing did", () => {
    expect(meetingSteps(meetings, meetings)).toEqual([]);
    expect(meetingSteps(meetings, change("seminar", "term", [5, 3]))).toEqual([
      {
        name: "schedule.meetings_set",
        args: {
          kind: "seminar",
          period: "term",
          days: ["wednesday", "friday"],
          from: "18:00",
          to: "20:00",
        },
      },
    ]);
  });

  it("empties a period without asking for its hours, and leaves an empty one alone", () => {
    expect(meetingSteps(meetings, change("seminar", "term", []))).toEqual([
      { name: "schedule.meetings_set", args: { kind: "seminar", period: "term", days: [] } },
    ]);
    expect(meetingSteps(meetings, change("deepintodeep", "term", []))).toEqual([]);
  });
});
