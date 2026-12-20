import { InputRule, Node, type Editor, type JSONContent } from "@tiptap/core";
import { NodeSelection, TextSelection } from "@tiptap/pm/state";
import katex from "katex";

// Inline equations, written as in Notion: type $$E=mc^2$$ (the closing $$
// turns it into an equation), or press ⌘/Ctrl+Shift+E (the selected text
// becomes the equation, or an empty one opens for typing). Clicking an
// equation opens its TeX for editing; Enter or Esc closes it, and an
// equation left empty is removed. Stored in Markdown as $E=mc^2$, the form
// the Notion import writes too.

/** $…$ with no space just inside the dollars and no digit right after: "$5 and $10" stays text. */
const INLINE = /^\$(?!\s)((?:\\.|[^\\$\n])+?)(?<!\s)\$(?!\d)/;

/** The node a TeX text is stored as. */
export const mathNode = (latex: string): JSONContent => ({ type: "inlineMath", attrs: { latex } });

/** Turns the selected text into an equation, or inserts an empty one, and opens it for editing. */
export function insertInlineMath(editor: Editor) {
  const { state } = editor;
  const type = state.schema.nodes.inlineMath;
  const { from, to, empty } = state.selection;
  const latex = empty ? "" : state.doc.textBetween(from, to, " ");
  const tr = state.tr.replaceSelectionWith(type.create({ latex }));
  // Selected, so its editor opens at once.
  tr.setSelection(NodeSelection.create(tr.doc, from));
  editor.view.dispatch(tr);
  return true;
}

function render(target: HTMLElement, latex: string) {
  if (!latex.trim()) {
    target.textContent = "수식";
    target.dataset.empty = "";
    return;
  }
  delete target.dataset.empty;
  katex.render(latex, target, { throwOnError: false, displayMode: false });
}

export const InlineMath = Node.create({
  name: "inlineMath",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return { latex: { default: "" } };
  },

  parseHTML() {
    return [
      {
        tag: "span[data-latex]",
        getAttrs: (el) => ({ latex: el.getAttribute("data-latex") ?? "" }),
      },
    ];
  },

  renderHTML({ node }) {
    return ["span", { "data-latex": node.attrs.latex, class: "inline-math" }, node.attrs.latex];
  },

  markdownTokenizer: {
    name: "inlineMath",
    level: "inline",
    start: (src: string) => src.indexOf("$"),
    tokenize(src: string) {
      const match = INLINE.exec(src);
      return match ? { type: "inlineMath", raw: match[0], latex: match[1] } : undefined;
    },
  },

  parseMarkdown(token) {
    return mathNode(String(token.latex ?? ""));
  },

  renderMarkdown(node) {
    const latex = String(node.attrs?.latex ?? "").trim();
    return latex ? `$${latex}$` : "";
  },

  addInputRules() {
    return [
      // The whole $$…$$ becomes the equation, dollars included.
      new InputRule({
        find: /(?<!\$)\$\$([^$\n]*[^$\s][^$\n]*)\$\$$/,
        handler: ({ state, range, match }) => {
          state.tr.replaceWith(range.from, range.to, this.type.create({ latex: match[1].trim() }));
        },
      }),
    ];
  },

  addKeyboardShortcuts() {
    return {
      "Mod-Shift-e": ({ editor }) => insertInlineMath(editor),
    };
  },

  addNodeView() {
    return ({ node, editor, getPos }) => {
      let current = node;
      const dom = document.createElement("span");
      dom.className = "inline-math";
      dom.contentEditable = "false";
      const face = document.createElement("span");
      dom.append(face);
      render(face, current.attrs.latex);

      let box: HTMLElement | null = null;
      const position = () => (typeof getPos === "function" ? getPos() : undefined);

      const close = (moveAfter: boolean) => {
        if (!box) return;
        // Cleared first: removing the focused input fires its blur, which calls this again.
        const closing = box;
        box = null;
        closing.remove();
        dom.classList.remove("is-editing");
        const at = position();
        if (at === undefined) return;
        const { state } = editor.view;
        const here = state.doc.nodeAt(at);
        if (!here || here.type.name !== "inlineMath") return;
        let tr = state.tr;
        if (!String(here.attrs.latex).trim()) tr = tr.delete(at, at + here.nodeSize);
        else if (moveAfter) tr = tr.setSelection(TextSelection.create(tr.doc, at + here.nodeSize));
        editor.view.dispatch(tr);
        editor.view.focus();
      };

      const open = () => {
        if (box || !editor.isEditable) return;
        dom.classList.add("is-editing");
        box = document.createElement("span");
        box.className = "inline-math-editor";
        const input = document.createElement("input");
        input.type = "text";
        input.value = current.attrs.latex;
        input.placeholder = "E = mc^2";
        input.setAttribute("aria-label", "수식 (TeX)");
        input.spellcheck = false;
        input.addEventListener("input", () => {
          const at = position();
          if (at === undefined) return;
          editor.view.dispatch(editor.view.state.tr.setNodeAttribute(at, "latex", input.value));
        });
        input.addEventListener("keydown", (event) => {
          event.stopPropagation();
          if (event.key === "Enter" || event.key === "Escape" || event.key === "Tab") {
            event.preventDefault();
            close(true);
          }
        });
        input.addEventListener("blur", () => close(false));
        box.append(input);
        dom.append(box);
        requestAnimationFrame(() => {
          input.focus();
          input.select();
        });
      };

      dom.addEventListener("mousedown", (event) => {
        if (box?.contains(event.target as globalThis.Node)) return;
        event.preventDefault();
        const at = position();
        if (at === undefined) return;
        editor.view.dispatch(
          editor.view.state.tr.setSelection(NodeSelection.create(editor.view.state.doc, at)),
        );
        open();
      });

      return {
        dom,
        update(next) {
          if (next.type.name !== "inlineMath") return false;
          current = next;
          render(face, next.attrs.latex);
          return true;
        },
        selectNode() {
          dom.classList.add("ProseMirror-selectednode");
          open();
        },
        deselectNode() {
          dom.classList.remove("ProseMirror-selectednode");
        },
        stopEvent: (event) => !!box && box.contains(event.target as globalThis.Node),
        ignoreMutation: () => true,
        destroy() {
          box?.remove();
        },
      };
    };
  },
});
