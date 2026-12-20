import { describe, expect, it } from "vitest";

import {
  commitKeyword,
  draftKeywords,
  keywordDraft,
  removeKeyword,
  typeKeywords,
} from "./keywords";

const limits = { max: 3, length: 10 };

describe("typeKeywords", () => {
  it("keeps typing until a comma", () => {
    expect(typeKeywords(keywordDraft([]), "VL", limits)).toEqual({ keywords: [], typing: "VL" });
  });

  it("turns the part before a comma into a pill", () => {
    expect(typeKeywords(keywordDraft([]), "VLA,", limits)).toEqual({
      keywords: ["VLA"],
      typing: "",
    });
  });

  it("splits a pasted list, keeping the last part typed", () => {
    expect(typeKeywords(keywordDraft([]), "VLA, Robotics,  RL", limits)).toEqual({
      keywords: ["VLA", "Robotics"],
      typing: "RL",
    });
  });

  it("takes a full-width comma too", () => {
    expect(typeKeywords(keywordDraft([]), "인공 시각，", limits).keywords).toEqual(["인공 시각"]);
  });

  it("drops repeats, ignoring case, and empty parts", () => {
    expect(typeKeywords(keywordDraft(["VLA"]), "vla,, ,RL,", limits).keywords).toEqual([
      "VLA",
      "RL",
    ]);
  });

  it("stops at the limit and cuts long keywords", () => {
    expect(typeKeywords(keywordDraft([]), "a,b,c,d,", limits).keywords).toEqual(["a", "b", "c"]);
    expect(typeKeywords(keywordDraft([]), "abcdefghijklmn,", limits).keywords).toEqual([
      "abcdefghij",
    ]);
    expect(typeKeywords(keywordDraft([]), "abcdefghijklmn", limits).typing).toBe("abcdefghij");
  });
});

describe("commitKeyword and draftKeywords", () => {
  it("make what is typed a pill", () => {
    const draft = { keywords: ["VLA"], typing: " Robotics " };
    expect(commitKeyword(draft, limits)).toEqual({ keywords: ["VLA", "Robotics"], typing: "" });
    expect(draftKeywords(draft, limits)).toEqual(["VLA", "Robotics"]);
  });

  it("leave the pills alone when nothing is typed", () => {
    expect(draftKeywords(keywordDraft(["VLA"]), limits)).toEqual(["VLA"]);
  });
});

describe("removeKeyword", () => {
  it("removes one pill and keeps what is typed", () => {
    expect(removeKeyword({ keywords: ["a", "b", "c"], typing: "d" }, 1)).toEqual({
      keywords: ["a", "c"],
      typing: "d",
    });
  });
});
