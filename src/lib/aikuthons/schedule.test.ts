import { describe, expect, it } from "vitest";

import {
  aikuthonCountdown,
  aikuthonPhase,
  announcedAikuthon,
  announcementDays,
  applyPeriodPhrase,
  contestDaysPhrase,
  nextAikuthonChange,
  nextAnnouncementChange,
} from "./schedule";

const empty = {
  announcedFrom: null,
  applyOpensOn: null,
  applyClosesOn: null,
  applyUrl: null,
  resultsOn: null,
  announcedUntil: null,
};
const contest = {
  id: "14",
  startsOn: "2027-02-26",
  endsOn: "2027-02-27",
  datePrecision: "day" as const,
  schedule: {
    ...empty,
    applyOpensOn: "2027-02-02",
    applyClosesOn: "2027-02-15",
    applyUrl: "https://example.com/apply",
    resultsOn: "2027-03-02",
  },
};
const at = (iso: string) => Date.parse(iso);
const kst = (day: string, time = "00:00:00") => at(`${day}T${time}+09:00`);

describe("announcementDays", () => {
  it("reads empty days as a week around the contest", () => {
    expect(announcementDays(contest)).toEqual({ from: "2027-01-26", until: "2027-03-09" });
    expect(announcementDays({ ...contest, schedule: empty })).toEqual({
      from: "2027-02-19",
      until: "2027-03-06",
    });
  });

  it("keeps stored days and announces nothing known only by its month", () => {
    expect(
      announcementDays({
        ...contest,
        schedule: {
          ...contest.schedule,
          announcedFrom: "2027-01-10",
          announcedUntil: "2027-03-31",
        },
      }),
    ).toEqual({ from: "2027-01-10", until: "2027-03-31" });
    expect(announcementDays({ ...contest, datePrecision: "month" })).toBeNull();
  });
});

describe("aikuthonPhase", () => {
  it("follows the contest from its announcement to the end of it", () => {
    expect(aikuthonPhase(contest, kst("2027-01-25", "23:59:59"))).toBe("none");
    expect(aikuthonPhase(contest, kst("2027-01-26"))).toBe("announced");
    expect(aikuthonPhase(contest, kst("2027-02-02"))).toBe("applying");
    expect(aikuthonPhase(contest, kst("2027-02-15", "23:59:59"))).toBe("applying");
    expect(aikuthonPhase(contest, kst("2027-02-16"))).toBe("ready");
    expect(aikuthonPhase(contest, kst("2027-02-26"))).toBe("live");
    expect(aikuthonPhase(contest, kst("2027-02-27", "23:59:59"))).toBe("live");
    expect(aikuthonPhase(contest, kst("2027-02-28"))).toBe("judging");
    expect(aikuthonPhase(contest, kst("2027-03-02", "12:00:00"))).toBe("judging");
    expect(aikuthonPhase(contest, kst("2027-03-03"))).toBe("done");
    expect(aikuthonPhase(contest, kst("2027-03-09", "23:59:59"))).toBe("done");
    expect(aikuthonPhase(contest, kst("2027-03-10"))).toBe("none");
  });

  it("goes straight from announced to the day without applications, and to done without a results day", () => {
    const plain = { ...contest, schedule: empty };
    expect(aikuthonPhase(plain, kst("2027-02-20"))).toBe("announced");
    expect(aikuthonPhase(plain, kst("2027-02-26"))).toBe("live");
    expect(aikuthonPhase(plain, kst("2027-02-28"))).toBe("done");
  });

  it("keeps applications that close on the day open until the contest begins", () => {
    const sameDay = {
      ...contest,
      schedule: { ...contest.schedule, applyClosesOn: "2027-02-26" },
    };
    expect(aikuthonPhase(sameDay, kst("2027-02-25", "23:00:00"))).toBe("applying");
    expect(aikuthonPhase(sameDay, kst("2027-02-26"))).toBe("live");
    expect(aikuthonPhase(sameDay, kst("2027-02-27"))).toBe("live");
  });

  it("never announces the contests of the past", () => {
    expect(aikuthonPhase({ ...contest, datePrecision: "month" }, kst("2027-02-26"))).toBe("none");
  });
});

describe("nextAikuthonChange", () => {
  it("names the next midnight the phase changes, then nothing", () => {
    expect(nextAikuthonChange(contest, kst("2027-02-03"))).toBe(kst("2027-02-16"));
    expect(nextAikuthonChange(contest, kst("2027-03-05"))).toBe(kst("2027-03-10"));
    expect(nextAikuthonChange(contest, kst("2027-03-10"))).toBeNull();
  });
});

describe("aikuthonCountdown", () => {
  const count = (day: string) => {
    const now = kst(day, "12:00:00");
    return aikuthonCountdown(contest, aikuthonPhase(contest, now), now);
  };
  it("counts to the next step, and the day of the contest while it runs", () => {
    expect(count("2027-01-30")).toBe(3); // to applications
    expect(count("2027-02-15")).toBe(0); // the last day to apply
    expect(count("2027-02-24")).toBe(2); // to the day
    expect(count("2027-02-26")).toBe(1); // first day
    expect(count("2027-02-27")).toBe(2); // second day
    expect(count("2027-03-01")).toBe(1); // to the results
    expect(count("2027-03-04")).toBeNull();
  });
});

describe("announcedAikuthon", () => {
  const later = {
    ...contest,
    id: "15",
    startsOn: "2027-03-08",
    endsOn: null,
    schedule: empty,
  };
  it("picks the contest announced first, and nothing when none is", () => {
    expect(announcedAikuthon([later, contest], kst("2027-03-05"))?.id).toBe("14");
    expect(announcedAikuthon([later, contest], kst("2027-03-12"))?.id).toBe("15");
    expect(announcedAikuthon([later, contest], kst("2026-12-28"))).toBeNull();
    expect(nextAnnouncementChange([later, contest], kst("2027-03-05"))).toBe(kst("2027-03-08"));
  });
});

describe("phrases", () => {
  it("says the days of the contest and of applications", () => {
    expect(contestDaysPhrase(contest)).toBe("2월 26일 (금)부터 2월 27일 (토)까지");
    expect(contestDaysPhrase({ startsOn: "2027-02-26", endsOn: null })).toBe("2월 26일 (금)에");
    expect(applyPeriodPhrase(contest)).toBe("2월 2일 (화)부터 2월 15일 (월) 23:59까지");
    expect(applyPeriodPhrase({ ...contest, schedule: empty })).toBeNull();
  });
});
