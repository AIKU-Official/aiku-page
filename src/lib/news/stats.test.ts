import { describe, expect, it } from "vitest";

import { chosenNames, hashForView, offeredOf, toggleChosen, viewFromHash } from "./filter";
import { openYearFrom, seriesOf, venuesOf, yearsOf } from "./stats";

const paper = (venueName: string | null, date: string | null) => ({ venueName, date });
const papers = [
  paper("CVPR", "2026-06"),
  paper("CVPR", "2023"),
  paper("ACL", "2026-07-01"),
  paper("대한전자공학회논문지", null),
  paper(null, "2025"),
];

describe("papers a year", () => {
  it("has every year from the first to the last, empty ones too", () => {
    expect(yearsOf(papers)).toEqual([2023, 2024, 2025, 2026]);
    expect(yearsOf([paper("ACL", null)])).toEqual([]);
  });

  it("counts each year, and the undated in the total only", () => {
    expect(seriesOf("전체", papers, yearsOf(papers))).toEqual({
      name: "전체",
      count: 5,
      perYear: [1, 0, 1, 2],
    });
  });

  it("lists the conferences by how many papers they have, then by name", () => {
    expect(venuesOf(papers).map((venue) => `${venue.value} ${venue.count}`)).toEqual([
      "CVPR 2",
      "대한전자공학회논문지 1",
      "ACL 1",
    ]);
  });
});

describe("openYearFrom", () => {
  it("closes a year in December, when its conferences are over", () => {
    expect(openYearFrom("2026-11-30")).toBe(2026);
    expect(openYearFrom("2026-12-26")).toBe(2027);
    expect(openYearFrom("2027-01-01")).toBe(2027);
  });
});

describe("the filter's choices", () => {
  it("keep their places while others come and go", () => {
    const three = ["CVPR", "ACL", "ICLR"].reduce(toggleChosen, [] as readonly (string | null)[]);
    const without = toggleChosen(three, "ACL");
    expect(without).toEqual(["CVPR", null, "ICLR"]);
    expect(chosenNames(without)).toEqual(["CVPR", "ICLR"]);
    expect(toggleChosen(without, "RSS")).toEqual(["CVPR", "RSS", "ICLR"]);
  });

  it("fall away once they are offered no more, the others in their places", () => {
    expect(offeredOf(["CVPR", null, "ICLR"], ["ICLR", "RSS"])).toEqual([null, null, "ICLR"]);
  });

  it("go into the address with the page and come back, without what is not offered", () => {
    const view = { chosen: ["ITC-CSCC", "학회 A&B"], page: 2 };
    expect(viewFromHash(hashForView(view), view.chosen)).toEqual(view);
    expect(hashForView({ chosen: [null, "CVPR"], page: 0 })).toBe("#show-CVPR");
    expect(hashForView({ chosen: [null], page: 0 })).toBe("");
    expect(viewFromHash("#show-CVPR,NONE,CVPR,%E0%A4%A&page-0", ["CVPR"])).toEqual({
      chosen: ["CVPR"],
      page: 0,
    });
    expect(viewFromHash("#projects", ["CVPR"])).toEqual({ chosen: [], page: 0 });
  });
});
