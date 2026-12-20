import type { JSONContent } from "@tiptap/core";

import { mathNode } from "./inline-math";
import { fromMarkdown, toMarkdown } from "./rich-text";

// Notion's text cells (a database property's rich_text) as the site's rich
// text, for the Notion import. A cell holds lines, not blocks, so its lists
// were typed by hand: "1." or "1)" for numbered items, "-", "*", "•", "◦",
// "▪", "‣" for bullets, nested by indenting with spaces. Those become real
// lists, nested as indented; an indented line that is not an item continues
// the item above it, and an empty line stays an empty line where it was.
// Bold, italic, underline, strikethrough, inline code and links are kept;
// colours are not, nor links into Notion. Equations become inline equations.

/** One piece of a Notion rich_text array (only the fields read here). */
export type NotionText = {
  type: string;
  plain_text: string;
  href?: string | null;
  equation?: { expression: string };
  annotations?: Partial<
    Record<"bold" | "italic" | "strikethrough" | "underline" | "code", boolean>
  >;
};

type Mark = NonNullable<JSONContent["marks"]>[number];
/** A run of text with its marks; an equation is one piece holding MATH as its text. */
type Piece = { text: string; marks: Mark[]; math?: string };

/** Stands for an equation in a line's text, one character long, so lines are measured as before. */
const MATH = "\ufffc";

const BULLET = /^[-*•◦▪‣][ \t\u00a0]+/;
const NUMBER = /^(\d{1,9})[.)][ \t\u00a0]+/;
const INDENT = /^[ \t\u00a0\u3000]*/;

/** A tab counts as four spaces, an ideographic space as two. */
const indentWidth = (indent: string) =>
  [...indent].reduce((sum, char) => sum + (char === "\t" ? 4 : char === "\u3000" ? 2 : 1), 0);

/** A link that leaves for the web; links into Notion (relative or notion.so) are dropped. */
function webLink(href: string | null | undefined) {
  if (!href || !/^https?:\/\//i.test(href)) return null;
  try {
    return /(^|\.)notion\.(so|site)$/i.test(new URL(href).hostname) ? null : href;
  } catch {
    return null;
  }
}

function marksOf(part: NotionText): Mark[] {
  const a = part.annotations ?? {};
  // Inline code takes no other mark.
  if (a.code) return [{ type: "code" }];
  const marks: Mark[] = [];
  if (a.bold) marks.push({ type: "bold" });
  if (a.italic) marks.push({ type: "italic" });
  if (a.underline) marks.push({ type: "underline" });
  if (a.strikethrough) marks.push({ type: "strike" });
  const href = webLink(part.href);
  if (href) marks.push({ type: "link", attrs: { href } });
  return marks;
}

/** The cell's lines, each a run of marked pieces. */
function linesOf(parts: NotionText[]): Piece[][] {
  const lines: Piece[][] = [[]];
  for (const part of parts) {
    if (part.type === "equation") {
      const math = (part.equation?.expression ?? part.plain_text ?? "")
        .replace(/\s*\n\s*/g, " ")
        .trim();
      if (math) lines[lines.length - 1].push({ text: MATH, marks: [], math });
      continue;
    }
    const text = part.plain_text ?? "";
    const marks = marksOf(part);
    text.split(/\r?\n/).forEach((chunk, index) => {
      if (index > 0) lines.push([]);
      if (chunk) lines[lines.length - 1].push({ text: chunk, marks });
    });
  }
  return lines;
}

/** Drops the first `count` characters of a line. */
function dropStart(line: Piece[], count: number): Piece[] {
  const out: Piece[] = [];
  for (const piece of line) {
    if (count >= piece.text.length) {
      count -= piece.text.length;
      continue;
    }
    out.push({ ...piece, text: piece.text.slice(count) });
    count = 0;
  }
  return out;
}

/** Spaces at the end of a line, which Markdown drops, are dropped here too. */
function trimEnd(line: Piece[]): Piece[] {
  const out = [...line];
  while (out.length) {
    const last = out[out.length - 1];
    const text = last.text.replace(/[ \t\u00a0\u3000]+$/, "");
    if (text) {
      out[out.length - 1] = { ...last, text };
      break;
    }
    out.pop();
  }
  return out;
}

const textNodes = (line: Piece[]): JSONContent[] =>
  line.map(({ text, marks, math }) =>
    math !== undefined
      ? mathNode(math)
      : { type: "text", text, ...(marks.length ? { marks } : {}) },
  );

const paragraph = (line: Piece[] = []): JSONContent => {
  const content = textNodes(line);
  return { type: "paragraph", ...(content.length ? { content } : {}) };
};

type Level = {
  indent: number;
  kind: "bulletList" | "orderedList";
  list: JSONContent;
  item: JSONContent;
};

/** The document a Notion text cell holds. */
export function notionTextDocument(parts: NotionText[]): JSONContent {
  const doc: JSONContent[] = [];
  const open: Level[] = [];
  let blanks = 0;

  const children = (node: JSONContent) => (node.content ??= []);
  /** Empty lines seen so far go where the writing stands: in the open item, or the page. */
  const flushBlanks = () => {
    const into = open.length ? children(open[open.length - 1].item) : doc;
    if (doc.length || open.length) for (; blanks > 0; blanks--) into.push(paragraph());
    blanks = 0;
  };

  for (const line of linesOf(parts).map(trimEnd)) {
    const raw = line.map((piece) => piece.text).join("");
    if (raw.trim() === "") {
      blanks += 1;
      continue;
    }
    const indentText = INDENT.exec(raw)![0];
    const indent = indentWidth(indentText);
    const rest = raw.slice(indentText.length);
    const number = NUMBER.exec(rest);
    const marker = number ?? BULLET.exec(rest);

    if (!marker) {
      if (indent > 0 && open.length) {
        flushBlanks();
        while (open.length > 1 && open[open.length - 1].indent >= indent) open.pop();
        children(open[open.length - 1].item).push(paragraph(dropStart(line, indentText.length)));
      } else {
        open.length = 0;
        flushBlanks();
        doc.push(paragraph(dropStart(line, indentText.length)));
      }
      continue;
    }

    flushBlanks();
    const kind = number ? "orderedList" : "bulletList";
    while (open.length && open[open.length - 1].indent > indent) open.pop();
    const item: JSONContent = {
      type: "listItem",
      content: [paragraph(dropStart(line, indentText.length + marker[0].length))],
    };
    const top = open[open.length - 1];
    if (top && top.indent === indent && top.kind === kind) {
      children(top.list).push(item);
      top.item = item;
      continue;
    }
    if (top && top.indent === indent) open.pop();
    const parent = open.length ? children(open[open.length - 1].item) : doc;
    // A list of the same kind right before (one indented further, say) goes on:
    // Markdown would join the two anyway.
    const before = parent[parent.length - 1];
    const list: JSONContent =
      before?.type === kind
        ? before
        : { type: kind, ...(number ? { attrs: { start: Number(number[1]) } } : {}), content: [] };
    if (list !== before) parent.push(list);
    children(list).push(item);
    open.push({ indent, kind, list, item });
  }
  return { type: "doc", content: doc.length ? doc : [paragraph()] };
}

/** Marks Markdown cannot hold there (bold around a lone quotation mark, say) are dropped, with the rest. */
const withoutMarks = (parts: NotionText[]): NotionText[] =>
  parts.map(({ annotations: _annotations, href: _href, ...part }) => part);

/** The words of a document, a line per paragraph, without marks or nesting. */
function wordsOf(node: JSONContent): string {
  if (node.type === "text") return node.text ?? "";
  if (node.type === "inlineMath") return `$${node.attrs?.latex ?? ""}$`;
  const inner = (node.content ?? []).map(wordsOf);
  return node.type === "paragraph" ? inner.join("") : inner.join("\n");
}

/**
 * The Markdown of a document, as it will read back. If reading it back moves
 * only marks or nesting (a bare web address becomes a link, say), what it
 * reads as is kept; if it would change the words, there is none.
 */
function settled(doc: JSONContent) {
  const first = toMarkdown(doc);
  const again = toMarkdown(fromMarkdown(first));
  if (again === first) return first;
  const steady = toMarkdown(fromMarkdown(again)) === again;
  return steady && wordsOf(fromMarkdown(again)) === wordsOf(doc) ? again : null;
}

/**
 * A Notion text cell as the Markdown the site keeps, made sure to read back
 * with the same words. Where its marks would not let it (`marksDropped`), it
 * is kept without them; its lines and lists are kept either way.
 */
export function notionTextMarkdown(parts: NotionText[]) {
  const markdown = settled(notionTextDocument(parts));
  if (markdown !== null) return { markdown, marksDropped: false };
  const plain = settled(notionTextDocument(withoutMarks(parts)));
  if (plain !== null) return { markdown: plain, marksDropped: true };
  throw new Error("A Notion text does not read back with the same words, even without its marks.");
}
