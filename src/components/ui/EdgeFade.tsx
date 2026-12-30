import clsx from "clsx";
import type { CSSProperties } from "react";

const FADES = {
  top: "inset-x-0 h-14 bg-linear-to-b mask-b-from-30%",
  bottom: "inset-x-0 h-14 bg-linear-to-t mask-t-from-30%",
  left: "inset-y-0 left-0 w-8 bg-linear-to-r mask-r-from-30%",
  right: "inset-y-0 right-0 w-8 bg-linear-to-l mask-l-from-30%",
};

/**
 * What passes out of sight at an edge, blurred under the fade the Dashboard's
 * calendar has; narrower at the sides, where it also covers the heading row
 * (`head` px high) in that row's own grey. `tone` is the ground it fades to.
 */
export function EdgeFade({
  edge,
  style,
  head,
  tone = "from-surface",
  shown,
}: {
  edge: keyof typeof FADES;
  style?: CSSProperties;
  head?: number;
  tone?: string;
  shown: boolean;
}) {
  const className = clsx(
    "pointer-events-none absolute z-2 to-transparent backdrop-blur-[2px] transition-opacity duration-200",
    FADES[edge],
    !shown && "opacity-0",
  );
  return (
    // Spans, since a formula that scrolls stands in a line of text.
    <>
      <span
        aria-hidden="true"
        style={{ ...style, ...(head ? { top: head } : null) }}
        className={clsx(className, tone)}
      />
      {head ? (
        <span
          aria-hidden="true"
          // One px short, so the heading row's rule runs on under it.
          style={{ ...style, bottom: "auto", height: head - 1 }}
          className={clsx(className, "from-surface-soft")}
        />
      ) : null}
    </>
  );
}
