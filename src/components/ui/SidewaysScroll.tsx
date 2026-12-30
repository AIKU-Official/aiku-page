"use client";

import clsx from "clsx";
import type { ReactNode, Ref } from "react";

import { EdgeFade } from "./EdgeFade";
import { useOutOfSight } from "./use-out-of-sight";

/**
 * Something that may be wider than the room there is (a table, a formula, code, a row of
 * tabs): it scrolls sideways within its own width, blurred at the side it is cut by, so
 * that it never makes the page itself wider. What fits looks as it would without this.
 */
export function SidewaysScroll({
  as: Box = "div",
  scroller,
  tone,
  className,
  children,
}: {
  /** "span" inside a line of text. */
  as?: "div" | "span";
  /** The element that scrolls, for whoever moves it. */
  scroller?: Ref<HTMLDivElement & HTMLSpanElement>;
  /** The ground its sides fade to, as EdgeFade's. */
  tone?: string;
  className?: string;
  children: ReactNode;
}) {
  const [left, moreLeft] = useOutOfSight();
  const [right, moreRight] = useOutOfSight();
  return (
    <Box className={clsx("relative isolate block overflow-hidden", className)}>
      <Box
        ref={scroller}
        className="block [scrollbar-width:none] overflow-x-auto overflow-y-hidden overscroll-x-contain"
      >
        {/* As wide as its content where that is wider, so that the marks stand at its two ends. */}
        <Box className="relative block w-full min-w-min">
          <span ref={left} aria-hidden="true" className="absolute inset-y-0 left-0 w-px" />
          {children}
          <span ref={right} aria-hidden="true" className="absolute inset-y-0 right-0 w-px" />
        </Box>
      </Box>
      <EdgeFade edge="left" tone={tone} shown={moreLeft} />
      <EdgeFade edge="right" tone={tone} shown={moreRight} />
    </Box>
  );
}
