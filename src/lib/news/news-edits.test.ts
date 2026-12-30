import { describe, expect, it } from "vitest";

import { addNews, newNews, newsForm, newsProblem, type StoredNews, updateNews } from "./news-edits";

const stored: StoredNews = {
  id: "n",
  title: "A Paper",
  venue: "CVPR 2026",
  members: [
    { name: "홍길동", member_id: "m1", author_position: "1*" },
    { name: "김철수", member_id: "m2", author_position: null },
  ],
  summary: "",
  link_url: "https://example.com",
  arxiv_url: null,
  people_count: 5,
  published_on: "2026-06-18",
};
const before = newsForm(stored);

describe("a paper or a piece of news being edited", () => {
  it("sends nothing when nothing changed", () => {
    expect(updateNews("n", before, newsForm(stored), true)).toEqual([]);
  });

  it("gives every author again when one's place changed, 0 where it is not known", () => {
    const form = { ...before, positions: { ...before.positions, m1: "2" } };
    expect(updateNews("n", before, form, true)).toEqual([
      {
        name: "publications.update",
        args: { publication: "n", members: ["m1", "m2"], author_positions: ["2", "0"] },
      },
    ]);
  });

  it("says a day left empty, which would else be today", () => {
    const form = { ...newNews(false, "2026-12-31"), title: "최우수상", date: "" };
    expect(addNews(form, false)).toEqual({
      name: "news.add",
      args: { title: "최우수상", kind: "award", published_on: "" },
    });
  });

  it("reads which author someone is as 3 or 1*", () => {
    expect(newsProblem(before)).toBeNull();
    expect(newsProblem({ ...before, positions: { m1: "first" } })).toBe(
      "홍길동의 저자 순서는 3 또는 1*처럼 입력해 주세요.",
    );
    expect(newsProblem({ ...before, title: " " })).toBe("제목을 입력해 주세요.");
    expect(newsProblem(newNews(false, "2026-12-31"))).toBe("수상 내용을 입력해 주세요.");
  });
});
