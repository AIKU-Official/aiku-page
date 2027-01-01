import { describe, expect, it } from "vitest";

import { daysOffOf, placed, sessionSteps, weekdaysSaid, withDay } from "./session-plan";
import type { PlannedProgram } from "./transition";

const seminar: PlannedProgram = {
  kind: "seminar",
  label: "Seminar",
  dates: [],
  draft: ["2027-01-14", "2027-01-21", "2027-01-28"],
  registered: 0,
  registered_dates: [],
  weekdays: { vacation: ["thursday"], term: ["thursday"] },
  carried_out: false,
};

const HALF = { season_ends_on: "2027-02-28", days_off: [] };

describe("the days of the sessions", () => {
  it("puts so many in from a day on, on the next of its weekdays", () => {
    expect(placed(HALF, seminar, "2027-01-15", 2)).toEqual({
      dates: ["2027-01-21", "2027-01-28"],
      said: "Seminar: 1월 21일 (목)부터 1월 28일 (목)까지 2회를 배치했습니다.",
    });
  });

  it("passes over a holiday on its weekday, makes up the count and says which", () => {
    const holidays = [
      { title: "대체공휴일", from: "2027-01-21", to: "2027-01-21" },
      { title: "휴일", from: "2027-01-22", to: "2027-01-22" },
    ];
    const { dates, said } = placed(
      { ...HALF, days_off: holidays },
      { ...seminar, draft: ["2027-01-14", "2027-01-28"] },
      "2027-01-14",
      2,
    );
    expect(dates).toEqual(["2027-01-14", "2027-01-28"]);
    expect(said).toContain("제외한 날짜: 1월 21일 (목) 대체공휴일.");
  });

  it("says when there are fewer days left than sessions, or none", () => {
    const few = placed(HALF, seminar, "2027-01-20", 5);
    expect(few.dates).toHaveLength(2);
    expect(few.said).toContain("남은 정기 요일이 없습니다");
    expect(placed(HALF, seminar, "2027-03-01", 1).dates).toEqual([]);
  });

  it("takes a day in and out, in order", () => {
    expect(withDay(["2027-01-21"], "2027-01-14", true)).toEqual(["2027-01-14", "2027-01-21"]);
    expect(withDay(["2027-01-14", "2027-01-21"], "2027-01-14", false)).toEqual(["2027-01-21"]);
  });

  it("says its weekdays once where the break and the term agree", () => {
    expect(weekdaysSaid(seminar)).toBe("목");
    expect(
      weekdaysSaid({ ...seminar, weekdays: { vacation: ["thursday"], term: ["tuesday"] } }),
    ).toBe("방학 목, 학기 화");
    expect(
      weekdaysSaid({ ...seminar, weekdays: { vacation: ["tuesday", "thursday"], term: [] } }),
    ).toBe("방학 화·목");
  });

  it("names every day of a holiday", () => {
    const off = daysOffOf({
      days_off: [{ title: "설날", from: "2027-02-06", to: "2027-02-09" }],
    });
    expect([...off.keys()]).toEqual(["2027-02-06", "2027-02-07", "2027-02-08", "2027-02-09"]);
  });

  it("saves only the programs that change", () => {
    const kept = { ...seminar, kind: "momentum", dates: ["2027-01-14"] };
    expect(
      sessionSteps([seminar, kept], {
        seminar: ["2027-01-21", "2027-01-14"],
        momentum: ["2027-01-14"],
      }),
    ).toEqual([
      {
        name: "transition.sessions_set",
        args: { kind: "seminar", dates: ["2027-01-14", "2027-01-21"] },
      },
    ]);
  });
});
