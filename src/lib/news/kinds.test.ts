import { describe, expect, it } from "vitest";

import type { NewsItem } from "@/lib/types";

import { newsByYear } from "./kinds";

const item = (id: string, date: string | null): NewsItem => ({
  id,
  date,
  kind: "paper",
  title: id,
  venue: "",
  summary: "",
  linkUrl: null,
  linkLabel: "보기",
  people: [],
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
