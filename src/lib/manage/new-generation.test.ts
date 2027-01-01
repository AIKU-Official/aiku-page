import { describe, expect, it } from "vitest";

import { comesWithGeneration, type NewGenerationPlan } from "./new-generation";

const plan: NewGenerationPlan = {
  promoted_to_senior: [],
  retired_to_ob: [],
  staying_active_ob: [],
  generation: { name: "10기", season_start_day: "2027-07-08", handover_day: "2027-07-01" },
  in_office: true,
  access_ended: [],
};

const TODAY = "2027-07-10";

describe("adding the next generation", () => {
  it("says nothing when nobody else is concerned", () => {
    expect(comesWithGeneration(plan, TODAY)).toBe("");
  });

  it("counts who becomes 시니어, and says from when until the season has started", () => {
    const promoted = { ...plan, promoted_to_senior: [{ name: "홍길동" }] };
    expect(comesWithGeneration(promoted, TODAY)).toBe("1명이 시니어가 됩니다.");
    expect(comesWithGeneration(promoted, "2027-07-02")).toMatch(
      /^시즌 시작일인 7월 8일.*에 1명이 시니어가 됩니다\.$/,
    );
  });

  it("names who becomes OB, and the day the rights change hands while it is to come", () => {
    const text = comesWithGeneration(
      {
        ...plan,
        in_office: false,
        retired_to_ob: [{ name: "홍길동" }, { name: "김철수" }],
      },
      TODAY,
    );
    expect(text).toMatch(/^2명이 OB가 됩니다: 홍길동, 김철수\. 권한 전환일인 7월 1일/);
    expect(text).toMatch(/10기에 배정된 권한만 적용됩니다\.$/);
  });
});
