import {
  Extension,
  markInputRule,
  wrappingInputRule,
  type Editor,
  type JSONContent,
} from "@tiptap/core";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import Paragraph from "@tiptap/extension-paragraph";
import { MarkdownManager } from "@tiptap/markdown";

import { InlineMath } from "./inline-math";
import { TextSelection } from "@tiptap/pm/state";
import StarterKit from "@tiptap/starter-kit";

// The rich text written on the site (session reviews), edited as Notion edits
// a page and stored as Markdown. One schema serves the editor
// (RichTextEditor), the Notion import (notion-text.ts) and the tests, so what
// is saved reads back as the same document.
//
// Kept to what Markdown can hold: paragraphs, headings 1–3, bulleted,
// numbered and to-do lists nested to any depth, quotes, code, dividers,
// bold, italic, underline (<u>), strikethrough, inline code, links, and
// inline equations ($…$, inline-math.ts).

/** An empty line, kept as its own paragraph (Markdown would collapse a bare blank line). */
const EMPTY_LINE = "&nbsp;";

/**
 * Text that Markdown would read as structure at the start of a line (a "#",
 * "1.", "a)", "iv.", "-", "+" or a line of dashes) is escaped, so a paragraph that only
 * begins like a heading or a list comes back as written. Leading spaces,
 * which Markdown drops or reads as code, are kept as no-break spaces.
 */
export function escapeLineStarts(markdown: string) {
  return markdown
    .split("\n")
    .map((line) =>
      line
        .replace(/^ +/, (spaces) => "\u00a0".repeat(spaces.length))
        .replace(/^(#{1,6})(?=\s|$)/, "\\$1")
        .replace(/^([-+])(?=\s|$)/, "\\$1")
        .replace(/^(\d{1,9}|[ivxlcdmIVXLCDM]+|[a-zA-Z]{1,2})([.)])(?=\s|$)/, "$1\\$2")
        .replace(/^([-=])(?=[-=\s]*$)/, "\\$1"),
    )
    .join("\n");
}

const ReviewParagraph = Paragraph.extend({
  renderMarkdown(node, helpers, ctx) {
    const content = Array.isArray(node.content) ? node.content : [];
    if (content.length === 0) return EMPTY_LINE;
    return escapeLineStarts(this.parent?.(node, helpers, ctx) ?? helpers.renderChildren(content));
  },
});

const LISTS = new Set(["bulletList", "orderedList", "taskList"]);
const ITEMS = new Set(["listItem", "taskItem"]);

/**
 * Tab on a paragraph right after a list moves it into the list's last item,
 * as Notion nests a block under the one above it.
 */
function nestUnderList(editor: Editor) {
  const { state } = editor;
  const { $from, $to } = state.selection;
  if ($from.depth !== 1 || !$from.sameParent($to) || $from.parent.type.name !== "paragraph") {
    return false;
  }
  const index = $from.index(0);
  if (index === 0 || !LISTS.has(state.doc.child(index - 1).type.name)) return false;
  const start = $from.before(1);
  const paragraph = $from.parent;
  // Inside the list's last item, after its last child.
  const at = start - 2;
  const tr = state.tr.delete(start, start + paragraph.nodeSize).insert(at, paragraph);
  tr.setSelection(
    TextSelection.create(tr.doc, at + 1 + $from.parentOffset, at + 1 + $to.parentOffset),
  );
  editor.view.dispatch(tr.scrollIntoView());
  return true;
}

/**
 * Shift-Tab on a paragraph nested in the last item of an outermost list (the
 * one Tab put there) moves it back out below the list.
 */
function liftOutOfList(editor: Editor) {
  const { state } = editor;
  const { $from, $to } = state.selection;
  if ($from.depth !== 3 || !$from.sameParent($to) || $from.parent.type.name !== "paragraph") {
    return false;
  }
  const item = $from.node(2);
  const list = $from.node(1);
  if (!ITEMS.has(item.type.name) || $from.index(2) === 0) return false;
  if ($from.index(2) !== item.childCount - 1 || $from.index(1) !== list.childCount - 1) {
    return false;
  }
  const start = $from.before(3);
  const paragraph = $from.parent;
  const listEnd = $from.after(1);
  const tr = state.tr.insert(listEnd, paragraph).delete(start, start + paragraph.nodeSize);
  const at = tr.mapping.map(listEnd) - paragraph.nodeSize;
  tr.setSelection(
    TextSelection.create(tr.doc, at + 1 + $from.parentOffset, at + 1 + $to.parentOffset),
  );
  editor.view.dispatch(tr.scrollIntoView());
  return true;
}

/**
 * What Notion does beyond Tiptap's own shortcuts ("- ", "1. ", "[] ", "# ",
 * "> ", "```", "---", **bold**, ⌘B / ⌘I / ⌘U / ⌘⇧S / ⌘E): ⌘S also strikes
 * through, ~text~ strikes through, '" ' starts a quote, and Tab never leaves
 * the box (Escape does). Runs after the lists' own Tab and Shift-Tab.
 */
const NotionKeys = Extension.create({
  name: "notionKeys",
  priority: 50,
  addKeyboardShortcuts() {
    return {
      "Mod-s": () => this.editor.commands.toggleStrike(),
      Tab: () => nestUnderList(this.editor) || true,
      "Shift-Tab": () => true,
      Escape: () => this.editor.commands.blur(),
    };
  },
  addInputRules() {
    const { strike } = this.editor.schema.marks;
    const { blockquote } = this.editor.schema.nodes;
    return [
      markInputRule({ find: /(?:^|\s)(~(?!\s)([^~]+?)(?<!\s)~)$/, type: strike! }),
      wrappingInputRule({ find: /^\s*"\s$/, type: blockquote! }),
    ];
  },
});

/** Shift-Tab out of a nested paragraph, before the lists lift their item. */
const NotionLift = Extension.create({
  name: "notionLift",
  priority: 200,
  addKeyboardShortcuts() {
    return { "Shift-Tab": () => liftOutOfList(this.editor) };
  },
});

/** The document's schema; the editor adds its placeholder, limit and Markdown. */
export const richTextExtensions = [
  StarterKit.configure({
    paragraph: false,
    heading: { levels: [1, 2, 3] },
    link: { openOnClick: false, autolink: true, defaultProtocol: "https" },
    trailingNode: false,
  }),
  ReviewParagraph,
  TaskList,
  TaskItem.configure({ nested: true }),
  NotionKeys,
  NotionLift,
  InlineMath,
];

type Escaper = { escapeMarkdownSyntax: (text: string) => string };

/**
 * Tiptap's Markdown, with "$" in text escaped too, so a dollar sign typed as
 * text never reads back as an equation. Tiptap escapes text in one private
 * method and offers no hook; the tests in rich-text.test.ts fail if a new
 * version stops calling it.
 */
function createMarkdown() {
  const created = new MarkdownManager({ extensions: richTextExtensions });
  const escaper = created as unknown as Escaper;
  const escape = escaper.escapeMarkdownSyntax.bind(created);
  escaper.escapeMarkdownSyntax = (text) => escape(text).replace(/\$/g, "\\$");
  return created;
}

let manager: MarkdownManager | null = null;
const markdown = () => (manager ??= createMarkdown());

/** Trailing empty lines are dropped, and a document with nothing in it is "". */
export function tidyMarkdown(text: string) {
  return text.replace(/(?:\s*&nbsp;)+\s*$/, "").trimEnd();
}

/** The Markdown kept for a document. */
export const toMarkdown = (doc: JSONContent) => tidyMarkdown(markdown().serialize(doc));

/**
 * Evens out what the parser leaves behind. Inside a numbered item, Tiptap's
 * list reader keeps one space of the indentation before a later paragraph and
 * reads an empty line there as the text "&nbsp;"; neither is ever written by
 * the site (leading spaces are kept as no-break spaces), so both are undone.
 */
function tidyDocument(node: JSONContent): JSONContent {
  if (node.type === "paragraph") {
    const content = (node.content ?? []).map((child) => ({ ...child }));
    const first = content[0];
    if (first?.type === "text" && first.text) first.text = first.text.replace(/^ +/, "");
    const rest = content.filter((child) => child.type !== "text" || child.text);
    const empty =
      rest.length === 0 || (rest.length === 1 && rest[0].text === EMPTY_LINE && !rest[0].marks);
    const { content: _content, ...paragraph } = node;
    return empty ? paragraph : { ...paragraph, content: rest };
  }
  return node.content ? { ...node, content: node.content.map(tidyDocument) } : node;
}

/** The document a stored Markdown text holds. */
export const fromMarkdown = (text: string) => tidyDocument(markdown().parse(text));
