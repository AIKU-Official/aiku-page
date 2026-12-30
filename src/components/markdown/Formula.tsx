"use client";

import { type ComponentProps, useLayoutEffect, useRef, useState } from "react";

import { SidewaysScroll } from "@/components/ui/SidewaysScroll";

/**
 * A formula within a line. KaTeX breaks it at its operators, as text is broken; where a
 * part between two of them is still wider than the text, the formula scrolls sideways on
 * a line of its own.
 */
export function InlineFormula(props: ComponentProps<"span">) {
  const formula = useRef<HTMLSpanElement>(null);
  const [wide, setWide] = useState(false);

  useLayoutEffect(() => {
    const element = formula.current;
    const text = element?.closest("p, li, td, th, blockquote, figcaption, h2, h3, h4, h5, h6");
    if (!element || !text) return;
    const measure = () => {
      const parts = [...element.querySelectorAll(".base")];
      const widest = Math.max(0, ...parts.map((part) => part.getBoundingClientRect().width));
      setWide(widest > text.clientWidth + 1);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(text);
    return () => observer.disconnect();
  }, [wide]);

  const drawn = <span ref={formula} {...props} />;
  return wide ? (
    <SidewaysScroll as="span" className="markdown-formula">
      {drawn}
    </SidewaysScroll>
  ) : (
    drawn
  );
}
