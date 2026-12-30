import { describe, expect, it } from "vitest";

import { paperLines } from "./paper-lines";

const paper = (venueName: string | null, year: number) => ({ venueName, date: `${year}-06` });
const papers = [paper("CVPR", 2025), paper("CVPR", 2026), paper("ACL", 2026), paper(null, 2025)];
const years = [2025, 2026];
const lines = (chosen: (string | null)[], places = 8) =>
  paperLines(papers, chosen, years, places).map(
    ({ name, place, perYear }) => `${place} ${name} ${perYear.join()}`,
  );

describe("paperLines", () => {
  it("draws every paper together while none is chosen", () => {
    expect(lines([])).toEqual(["all 전체 2,2"]);
    expect(lines([null])).toEqual(["all 전체 2,2"]);
  });

  it("gives each conference its own line, in the place it was chosen in", () => {
    expect(lines([null, "CVPR", "ACL"])).toEqual(["1 CVPR 1,1", "2 ACL 0,1"]);
  });

  it("adds those past the last place into one line", () => {
    expect(lines(["ACL", "CVPR", "RSS"], 1)).toEqual(["0 ACL 0,1", "rest 그 외 2곳 1,1"]);
  });
});
