import { describe, expect, it } from "vitest";

import { daysUntil } from "@/lib/time/days";

import {
  daysToNextStep,
  nextPhaseChange,
  recruitmentPeriod,
  recruitmentPhase,
  type Recruitment,
} from "./phase";

const round: Recruitment = {
  generation: 9,
  announcedFrom: "2026-12-09",
  recruitingStartDay: "2026-12-11",
  recruitingCloseDay: "2027-01-03",
  announcedUntil: "2027-01-08",
  recruitingFinalDay: null,
  applyUrl: "https://example.com/apply",
};
const at = (iso: string) => Date.parse(iso);

describe("recruitmentPhase", () => {
  it("says nothing before the round is announced or without a round", () => {
    expect(recruitmentPhase(round, at("2026-12-08T23:59:59+09:00"))).toBe("none");
    expect(recruitmentPhase(null, at("2026-12-20T12:00:00+09:00"))).toBe("none");
  });

  it("announces the round before applications open", () => {
    expect(recruitmentPhase(round, at("2026-12-09T00:00:00+09:00"))).toBe("upcoming");
    expect(recruitmentPhase(round, at("2026-12-10T23:59:59+09:00"))).toBe("upcoming");
  });

  it("is open from 00:00 on the first day through 23:59 on the last", () => {
    expect(recruitmentPhase(round, at("2026-12-11T00:00:00+09:00"))).toBe("open");
    expect(recruitmentPhase(round, at("2027-01-03T23:59:59+09:00"))).toBe("open");
  });

  it("says applications have closed until the end of the announcement, then nothing", () => {
    expect(recruitmentPhase(round, at("2027-01-04T00:00:00+09:00"))).toBe("closed");
    expect(recruitmentPhase(round, at("2027-01-08T23:59:59+09:00"))).toBe("closed");
    expect(recruitmentPhase(round, at("2027-01-09T00:00:00+09:00"))).toBe("none");
  });
});

describe("nextPhaseChange", () => {
  it("steps through the four moments, then nothing", () => {
    expect(nextPhaseChange(round, at("2026-12-01T12:00:00+09:00"))).toBe(
      at("2026-12-09T00:00:00+09:00"),
    );
    expect(nextPhaseChange(round, at("2026-12-09T12:00:00+09:00"))).toBe(
      at("2026-12-11T00:00:00+09:00"),
    );
    expect(nextPhaseChange(round, at("2026-12-20T12:00:00+09:00"))).toBe(
      at("2027-01-04T00:00:00+09:00"),
    );
    expect(nextPhaseChange(round, at("2027-01-05T12:00:00+09:00"))).toBe(
      at("2027-01-09T00:00:00+09:00"),
    );
    expect(nextPhaseChange(round, at("2027-01-09T00:00:00+09:00"))).toBeNull();
  });
});

describe("daysUntil", () => {
  it("counts Korean dates", () => {
    expect(daysUntil("2027-01-03", at("2027-01-01T01:00:00+09:00"))).toBe(2);
    // 23:30 UTC on 2 January is already 3 January in Korea.
    expect(daysUntil("2027-01-03", at("2027-01-02T23:30:00Z"))).toBe(0);
  });
});

describe("recruitmentPeriod", () => {
  it("names both days and the closing time", () => {
    expect(recruitmentPeriod(round)).toBe("12월 11일 (금)부터 1월 3일 (일) 23:59까지");
  });
});

describe("daysToNextStep", () => {
  const withResults: Recruitment = { ...round, recruitingFinalDay: "2027-01-08" };
  const step = (r: Recruitment, iso: string) =>
    daysToNextStep(r, recruitmentPhase(r, at(iso)), at(iso));

  it("counts to the opening while upcoming and to the close while open", () => {
    expect(step(round, "2026-12-09T12:00:00+09:00")).toBe(2);
    expect(step(round, "2027-01-01T12:00:00+09:00")).toBe(2);
  });

  it("counts to the results while closed, 0 on the day", () => {
    expect(step(withResults, "2027-01-04T00:00:00+09:00")).toBe(4);
    expect(step(withResults, "2027-01-08T23:59:59+09:00")).toBe(0);
  });

  it("has nothing to count to when closed without a results day, or without a round", () => {
    expect(step(round, "2027-01-05T12:00:00+09:00")).toBeNull();
    expect(daysToNextStep(null, "none", at("2027-01-05T12:00:00+09:00"))).toBeNull();
  });
});
