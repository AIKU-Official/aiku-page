import clsx from "clsx";
import type { ReactNode } from "react";

/** Placeholder shown when a list has nothing to display; `compact` is one low line, for a list that is often empty. */
export function EmptyNotice({
  compact = false,
  children,
}: {
  compact?: boolean;
  children: ReactNode;
}) {
  return (
    <p
      className={clsx(
        "rounded-card border border-dashed border-line-strong bg-surface text-muted",
        compact ? "px-5 py-4 text-small max-sm:px-4" : "px-6 py-12 text-center",
      )}
    >
      {children}
    </p>
  );
}
