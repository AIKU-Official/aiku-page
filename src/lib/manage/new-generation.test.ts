import { describe, expect, it } from "vitest";

import { comesWithGeneration, type NewGenerationPlan } from "./new-generation";

const plan: NewGenerationPlan = {
  retired_to_ob: [],
  generation: { name: "10기", starts_on: "2027-07-01" },
  in_office: true,
  access_ended: [],
};

describe("adding the next generation", () => {
  it("says nothing when nobody else is concerned", () => {
    expect(comesWithGeneration(plan)).toBe("");
  });

  it("counts who becomes 시니어, where the database says it", () => {
    expect(comesWithGeneration({ ...plan, promoted_to_senior: [] })).toBe("");
    expect(comesWithGeneration({ ...plan, promoted_to_senior: [{ name: "홍길동" }] })).toBe(
      "1명이 시니어가 됩니다.",
    );
  });

  it("names who becomes OB, and the day the rights change hands while it is to come", () => {
    const text = comesWithGeneration({
      ...plan,
      in_office: false,
      retired_to_ob: [{ name: "홍길동" }, { name: "김철수" }],
    });
    expect(text).toMatch(/^2명이 OB가 됩니다: 홍길동, 김철수\. 권한은 권한 전환일인 7월 1일/);
    expect(text).toMatch(/10기에 배정된 권한으로 전환됩니다\.$/);
  });
});
