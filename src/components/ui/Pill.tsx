import clsx from "clsx";
import type { ReactNode } from "react";

/** The small rounded label used for titles, grades, generations and prizes. */
// Never wider than its container: a long label is cut short with an ellipsis.
export const pillClassName =
  "inline-flex h-6 max-w-full items-center rounded-full px-2.5 text-label whitespace-nowrap";

/**
 * A pill; `tone` gives its colours (background and text classes). A label too
 * long for its row ends in an ellipsis; `title` then shows it whole on hover.
 */
export function Pill({
  tone = "bg-surface-soft text-body",
  className,
  title,
  children,
}: {
  tone?: string;
  className?: string;
  title?: string;
  children: ReactNode;
}) {
  return (
    <span className={clsx(pillClassName, tone, className)} title={title}>
      <span className="truncate">{children}</span>
    </span>
  );
}
