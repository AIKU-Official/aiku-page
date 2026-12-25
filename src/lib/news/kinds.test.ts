import { describe, expect, it } from "vitest";

import type { NewsItem } from "@/lib/types";

import { NEWS_KINDS, NEWS_PAGE_KINDS, newsByYear } from "./kinds";

const item = (id: string, date: string | null): NewsItem => ({
  id,
  date,
  kind: "paper",
  title: id,
  venue: "",
  venueName: null,
  summary: "",
  linkUrl: null,
  linkLabel: "보기",
  links: { arxiv: null, huggingface: null, github: null, project: null },
  people: [],
  others: 0,
});

describe("NEWS_PAGE_KINDS", () => {
  it("lists every kind on exactly one page", () => {
    expect(Object.values(NEWS_PAGE_KINDS).flat().sort()).toEqual(Object.keys(NEWS_KINDS).sort());
  });
});

describe("newsByYear", () => {
  it("groups by year, keeping the order given and the undated last", () => {
    const groups = newsByYear([
      item("a", "2026-11-12"),
      item("b", "2026-01-02"),
      item("c", "2025-07-30"),
      item("d", null),
    ]);
    expect(groups.map((group) => [group.year, group.items.map((row) => row.id)])).toEqual([
      ["2026", ["a", "b"]],
      ["2025", ["c"]],
      [null, ["d"]],
    ]);
  });
});
