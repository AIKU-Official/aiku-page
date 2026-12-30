import type { ComponentProps, ElementType } from "react";
import ReactMarkdown, { type Components, type ExtraProps } from "react-markdown";
import remarkCjkFriendly from "remark-cjk-friendly";
import rehypeKatex from "rehype-katex";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import type { PluggableList } from "unified";

import "katex/dist/katex.min.css";

import { SidewaysScroll } from "@/components/ui/SidewaysScroll";
import { remarkBlockquoteBreaks } from "@/lib/markdown/plugins/remark-blockquote-breaks";
import { remarkFigures } from "@/lib/markdown/plugins/remark-figures";
import { remarkNoIndentedCode } from "@/lib/markdown/plugins/remark-no-indented-code";
import { isExternalUrl, markdownUrlTransform } from "@/lib/markdown/url";

import { InlineFormula } from "./Formula";
import { MarkdownFigure } from "./MarkdownFigure";

const remarkPlugins = [
  remarkNoIndentedCode,
  remarkGfm,
  // $…$ and $$…$$ are typeset with KaTeX.
  remarkMath,
  remarkCjkFriendly,
  remarkBlockquoteBreaks,
  remarkFigures,
];

// A formula KaTeX cannot parse is shown as written instead of failing the page.
const rehypePlugins: PluggableList = [[rehypeKatex, { throwOnError: false, strict: false }]];

// Headings are shifted one level down (# → h2) so they sit below the project
// title, as in the legacy renderer.
const heading = (Tag: ElementType) =>
  function ShiftedHeading({ node: _node, ...props }: ComponentProps<"h2"> & { node?: unknown }) {
    return <Tag {...props} />;
  };

/** The address of a figure's picture: with another one it is another figure, which has not failed. */
const pictureOf = (figure: ExtraProps["node"]) =>
  figure?.children.flatMap((child) =>
    child.type === "element" && child.tagName === "img" ? [String(child.properties.src)] : [],
  )[0];

const components: Components = {
  h1: heading("h2"),
  h2: heading("h3"),
  h3: heading("h4"),
  h4: heading("h5"),
  h5: heading("h6"),
  h6: heading("h6"),
  a: ({ node: _node, href, ...props }) =>
    href && isExternalUrl(href) ? (
      <a href={href} target="_blank" rel="noreferrer" {...props} />
    ) : (
      <a href={href} {...props} />
    ),
  table: ({ node: _node, ...props }) => (
    <SidewaysScroll className="markdown-table">
      <table {...props} />
    </SidewaysScroll>
  ),
  pre: ({ node: _node, ...props }) => (
    <SidewaysScroll className="markdown-code" tone="from-aiku-black">
      <pre {...props} />
    </SidewaysScroll>
  ),
  // The spans KaTeX draws a formula with: the outermost one says which kind it is.
  span: ({ node: _node, ...props }) =>
    props.className === "katex-display" ? (
      <SidewaysScroll as="span" className="markdown-formula">
        <span {...props} />
      </SidewaysScroll>
    ) : props.className === "katex" ? (
      <InlineFormula {...props} />
    ) : (
      <span {...props} />
    ),
  figure: ({ node, ...props }) => <MarkdownFigure key={pictureOf(node)} {...props} />,
  // eslint-disable-next-line @next/next/no-img-element -- arbitrary author-provided images of unknown size
  img: ({ node: _node, alt, ...props }) => <img alt={alt ?? ""} loading="lazy" {...props} />,
};

/** Renders admin-authored project markdown. Raw HTML is not rendered. */
export function Markdown({ children }: { children: string }) {
  return (
    <div className="markdown-body">
      <ReactMarkdown
        remarkPlugins={remarkPlugins}
        rehypePlugins={rehypePlugins}
        components={components}
        urlTransform={markdownUrlTransform}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
