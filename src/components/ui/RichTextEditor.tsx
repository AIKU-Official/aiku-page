"use client";

import { CharacterCount, Placeholder } from "@tiptap/extensions";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import clsx from "clsx";
import { useEffect, useRef, type ReactNode } from "react";

import { insertInlineMath } from "@/lib/markdown/inline-math";
import { fromMarkdown, richTextExtensions, toMarkdown } from "@/lib/markdown/rich-text";
import { shortcutLabel } from "@/lib/ui/keys";
import { isPhone } from "@/lib/ui/viewport";

import "katex/dist/katex.min.css";

// A box for rich text written as in Notion: "- " starts a bulleted list, "1. "
// a numbered one, "[] " a to-do, "# " a heading, '" ' or "> " a quote, "```"
// code and "---" a divider; Tab and Shift-Tab indent and outdent; ⌘B, ⌘I,
// ⌘U, ⌘S and ⌘E bold, italicise, underline, strike through and mark code;
// $$x^2$$ or ⌘⇧E makes an inline equation (src/lib/markdown/inline-math.ts);
// and so does the bar over a selection (the way on phones). The value is
// Markdown (src/lib/markdown/rich-text.ts); `onChange` gets it as it is typed.

const MARKS: { mark: string; label: string; key: string; glyph: ReactNode }[] = [
  { mark: "bold", label: "굵게", key: "B", glyph: <span className="font-bold">B</span> },
  {
    mark: "italic",
    label: "기울임",
    key: "I",
    glyph: <span className="font-serif italic">I</span>,
  },
  { mark: "underline", label: "밑줄", key: "U", glyph: <span className="underline">U</span> },
  { mark: "strike", label: "취소선", key: "S", glyph: <span className="line-through">S</span> },
  {
    mark: "code",
    label: "코드",
    key: "E",
    glyph: <span className="font-mono text-[0.8125rem]">{"</>"}</span>,
  },
];

const BAR_BUTTON =
  "grid size-8 cursor-pointer place-items-center rounded-[0.5rem] text-[0.9375rem] text-body transition-colors hover:bg-surface-soft hover:text-ink focus-visible:outline-2 focus-visible:outline-green-500 aria-pressed:bg-surface-soft aria-pressed:text-green-800";

/** The bar over a selection: marks, each lit while the selection wears it. */
function FormatBar({ editor, scroller }: { editor: Editor; scroller?: HTMLElement | null }) {
  const active = useEditorState({
    editor,
    selector: ({ editor: current }) => MARKS.map(({ mark }) => current.isActive(mark)),
  });
  return (
    <BubbleMenu
      editor={editor}
      appendTo={() => document.body}
      options={{
        strategy: "fixed",
        // Below on phones, clear of the system's own menu over a selection.
        placement: isPhone() ? "bottom" : "top",
        offset: 8,
        flip: true,
        shift: { padding: 8 },
        ...(scroller ? { scrollTarget: scroller } : {}),
      }}
      className="z-40 flex gap-0.5 rounded-control border border-line bg-surface p-1 shadow-[0_2px_4px_rgb(29_29_29/0.06),0_8px_20px_rgb(29_29_29/0.1)]"
    >
      {MARKS.map(({ mark, label, key, glyph }, index) => (
        <button
          key={mark}
          type="button"
          aria-label={label}
          title={`${label} (${shortcutLabel(key)})`}
          aria-pressed={active[index]}
          // Keeps the selection in the box while the button is pressed.
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => editor.chain().focus().toggleMark(mark).run()}
          className={BAR_BUTTON}
        >
          {glyph}
        </button>
      ))}
      <button
        type="button"
        aria-label="수식"
        title={`수식 (${shortcutLabel("E", { shift: true })})`}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => insertInlineMath(editor)}
        className={BAR_BUTTON}
      >
        <span className="font-serif text-[0.875rem] italic">√x</span>
      </button>
    </BubbleMenu>
  );
}

export function RichTextEditor({
  value,
  onChange,
  label,
  placeholder,
  limit,
  className,
  scroller,
}: {
  /** Markdown. */
  value: string;
  onChange: (markdown: string) => void;
  label: string;
  placeholder?: string;
  /** The most characters of text (not counting Markdown). */
  limit?: number;
  className?: string;
  /** The element the box scrolls in, so the bar over a selection follows it. */
  scroller?: HTMLElement | null;
}) {
  // What this box last sent: a value that differs came from outside (another
  // device's review loaded over it) and replaces the content.
  const sent = useRef(value);
  const latestChange = useRef(onChange);
  useEffect(() => {
    latestChange.current = onChange;
  }, [onChange]);

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      ...richTextExtensions,
      Placeholder.configure({ placeholder }),
      CharacterCount.configure({ limit }),
    ],
    content: fromMarkdown(value),
    editorProps: {
      attributes: {
        class: clsx("rich-text flex-1", className),
        role: "textbox",
        "aria-multiline": "true",
        "aria-label": label,
      },
    },
    onUpdate: ({ editor: current }) => {
      const markdown = toMarkdown(current.getJSON());
      sent.current = markdown;
      latestChange.current(markdown);
    },
  });

  useEffect(() => {
    if (!editor || value === sent.current) return;
    sent.current = value;
    editor.commands.setContent(fromMarkdown(value), { emitUpdate: false });
  }, [editor, value]);

  return (
    <>
      {editor ? <FormatBar editor={editor} scroller={scroller} /> : null}
      {/* Fills a flex column it is put in, so a click anywhere in the box lands in the text. */}
      <EditorContent editor={editor} className="flex flex-1 flex-col" />
    </>
  );
}
