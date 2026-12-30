import { describe, expect, it } from "vitest";

import { narrowedNews, NEWS_FILTERS, newsStatusText } from "./archive";
import type { NewsItem } from "./types";

const { venue, kind } = NEWS_FILTERS;
const item = (id: string, rest: Partial<NewsItem>) =>
  ({ id, venueName: null, ...rest }) as NewsItem;
const items = [
  item("a", { kind: "paper", venueName: "CVPR" }),
  item("b", { kind: "paper", venueName: "ACL" }),
  item("c", { kind: "paper" }),
  item("d", { kind: "notice" }),
];
const ids = (list: NewsItem[]) => list.map(({ id }) => id).join("");

describe("narrowing the news", () => {
  it("shows what matches any choice, and everything without one", () => {
    expect(ids(narrowedNews(items, venue, ["CVPR", "ACL"]))).toBe("ab");
    expect(ids(narrowedNews(items, kind, ["notice"]))).toBe("d");
    expect(ids(narrowedNews(items, venue, []))).toBe("abcd");
  });

  it("offers only the kinds there are, in their order", () => {
    expect(kind.options(items)).toEqual([
      { value: "paper", count: 3 },
      { value: "notice", count: 1 },
    ]);
  });
});

describe("newsStatusText", () => {
  it("names up to three choices and counts more", () => {
    expect(newsStatusText(venue, [], 12)).toBe("전체 논문 12편을 표시하고 있습니다.");
    expect(newsStatusText(kind, ["award", "notice"], 4)).toBe(
      "수상, 소식 소식 4건을 표시하고 있습니다.",
    );
    expect(newsStatusText(venue, ["A", "B", "C", "D"], 5)).toBe(
      "선택한 학회 4개의 논문 5편을 표시하고 있습니다.",
    );
  });
});
