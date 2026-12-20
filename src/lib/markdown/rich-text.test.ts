import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "vitest";

import { notionTextDocument, notionTextMarkdown, type NotionText } from "./notion-text";
import { fromMarkdown, toMarkdown } from "./rich-text";

const t = (text: string, ...marks: string[]): JSONContent => ({
  type: "text",
  text,
  ...(marks.length ? { marks: marks.map((type) => ({ type })) } : {}),
});
const p = (...content: JSONContent[]): JSONContent => ({
  type: "paragraph",
  ...(content.length ? { content } : {}),
});
const li = (...content: JSONContent[]): JSONContent => ({ type: "listItem", content });
const doc = (...content: JSONContent[]): JSONContent => ({ type: "doc", content });

/** Saved and read back, then saved again: the same text both times. */
function stable(document: JSONContent) {
  const saved = toMarkdown(document);
  expect(toMarkdown(fromMarkdown(saved))).toBe(saved);
  return saved;
}

describe("rich text as Markdown", () => {
  it("keeps a paragraph that only begins like structure as text", () => {
    for (const text of ["# 1주차", "1. 첫째", "2) 둘째", "- 대시", "+ 더하기", "---", "==="]) {
      const saved = stable(doc(p(t(text))));
      expect(fromMarkdown(saved)).toEqual(doc(p(t(text))));
    }
  });

  it("keeps empty lines, at the top and inside list items", () => {
    const document = doc(p(t("위")), p(), {
      type: "orderedList",
      content: [li(p(t("하나")), p(t("이어서")), p()), li(p(t("둘")))],
    });
    const saved = stable(document);
    expect(fromMarkdown(saved)).toEqual(document);
  });

  it("drops trailing empty lines and gives an empty document as nothing", () => {
    expect(toMarkdown(doc(p(t("끝")), p(), p()))).toBe("끝");
    expect(toMarkdown(doc(p()))).toBe("");
  });

  it("round-trips marks, nested and to-do lists", () => {
    stable(
      doc(
        p(t("굵게", "bold"), t(" "), t("밑줄", "underline"), t(" "), t("취소", "strike")),
        {
          type: "bulletList",
          content: [li(p(t("a")), { type: "bulletList", content: [li(p(t("b")))] })],
        },
        {
          type: "taskList",
          content: [
            { type: "taskItem", attrs: { checked: true }, content: [p(t("한 일"))] },
            { type: "taskItem", attrs: { checked: false }, content: [p(t("할 일"))] },
          ],
        },
      ),
    );
  });
});

const plain = (text: string, annotations: NotionText["annotations"] = {}): NotionText => ({
  type: "text",
  plain_text: text,
  annotations,
});

describe("Notion text cells", () => {
  it("turns typed lists into nested lists, keeping where they start", () => {
    const cell = [plain("3. 셋\n  • 안쪽\n    ◦ 더 안쪽\n  이어지는 줄\n4. 넷")];
    expect(notionTextDocument(cell)).toEqual(
      doc({
        type: "orderedList",
        attrs: { start: 3 },
        content: [
          li(
            p(t("셋")),
            {
              type: "bulletList",
              content: [li(p(t("안쪽")), { type: "bulletList", content: [li(p(t("더 안쪽")))] })],
            },
            p(t("이어지는 줄")),
          ),
          li(p(t("넷"))),
        ],
      }),
    );
    stable(notionTextDocument(cell));
  });

  it("keeps empty lines where they were and lines as paragraphs", () => {
    expect(notionTextDocument([plain("\n첫 줄\n둘째 줄\n\n1. 항목\n\n2. 다음\n\n끝\n")])).toEqual(
      doc(
        p(t("첫 줄")),
        p(t("둘째 줄")),
        p(),
        {
          type: "orderedList",
          attrs: { start: 1 },
          content: [li(p(t("항목")), p()), li(p(t("다음")))],
        },
        p(),
        p(t("끝")),
      ),
    );
  });

  it("keeps marks and web links, not colours or links into Notion", () => {
    const { markdown, marksDropped } = notionTextMarkdown([
      plain("굵게", { bold: true }),
      plain(" 와 "),
      { ...plain("링크"), href: "https://arxiv.org/abs/1" },
      plain(" "),
      { ...plain("노션"), href: "/0123abcd" },
      plain(" "),
      { type: "equation", plain_text: "x^2", equation: { expression: "x^2" } },
    ]);
    expect(markdown).toBe("**굵게** 와 [링크](https://arxiv.org/abs/1) 노션 $x^2$");
    expect(marksDropped).toBe(false);
  });

  it("gives an empty cell as nothing", () => {
    expect(notionTextMarkdown([plain("\n \n")]).markdown).toBe("");
  });

  it("keeps the words when marks cannot be held, dropping the marks", () => {
    const result = notionTextMarkdown([plain("말: "), plain("“", { bold: true }), plain("인용”")]);
    expect(result).toEqual({ markdown: "말: “인용”", marksDropped: true });
  });
});

describe("inline equations", () => {
  it("reads $…$ as an equation and writes it back", () => {
    const doc = fromMarkdown("손실은 $\\mathcal{L} = -\\log p(x)$ 이다");
    const content = doc.content?.[0].content ?? [];
    expect(content.map((n) => n.type)).toEqual(["text", "inlineMath", "text"]);
    expect(content[1].attrs?.latex).toBe("\\mathcal{L} = -\\log p(x)");
    expect(toMarkdown(doc)).toBe("손실은 $\\mathcal{L} = -\\log p(x)$ 이다");
  });

  it("keeps dollar signs in text as text", () => {
    for (const text of ["가격은 $5 와 $10", "달러 $ 기호"]) {
      const doc = fromMarkdown(text);
      expect(doc.content?.[0].content?.every((n) => n.type === "text")).toBe(true);
    }
    const typed = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "$x$ 는 글자" }] }],
    };
    const stored = toMarkdown(typed);
    expect(stored).toBe("\\$x\\$ 는 글자");
    expect(fromMarkdown(stored).content?.[0].content).toEqual([
      { type: "text", text: "$x$ 는 글자" },
    ]);
  });
});
