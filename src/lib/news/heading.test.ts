import { describe, expect, it } from "vitest";

import { newsHeading } from "./heading";

describe("newsHeading", () => {
  it("heads a paper by its title and an award by its contest", () => {
    expect(newsHeading({ kind: "paper", title: "논문", venue: "CVPR 2026" })).toEqual({
      heading: "논문",
      detail: "CVPR 2026",
    });
    expect(newsHeading({ kind: "award", title: "대상", venue: "해커톤" })).toEqual({
      heading: "해커톤",
      detail: "대상",
    });
  });

  it("heads an award without a contest by the prize", () => {
    expect(newsHeading({ kind: "award", title: "대상", venue: "" })).toEqual({
      heading: "대상",
      detail: "",
    });
  });
});
