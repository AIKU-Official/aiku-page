import clsx from "clsx";
import type { ReactNode } from "react";

import { CloseIcon } from "./icons";

/** The small rounded label used for titles, grades, generations and prizes. */
// Never wider than its container: a long label is cut short with an ellipsis.
export const pillClassName =
  "inline-flex h-6 max-w-full items-center rounded-full px-2.5 text-label whitespace-nowrap";

/**
 * A pill; `tone` gives its colours (background and text classes). A label too
 * long for its row ends in an ellipsis; `title` then shows it whole on hover.
 * With `onRemove` it ends in an × that removes it (a keyword being edited);
 * `removeLabel` names that button for screen readers.
 */
export function Pill({
  tone = "bg-surface-soft text-body",
  className,
  title,
  onRemove,
  removeLabel = "지우기",
  children,
}: {
  tone?: string;
  className?: string;
  title?: string;
  onRemove?: () => void;
  removeLabel?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={clsx(pillClassName, tone, onRemove && "gap-0.5 pr-1", className)}
      title={title}
    >
      <span className="truncate">{children}</span>
      {onRemove ? (
        <button
          type="button"
          aria-label={removeLabel}
          // A click keeps the cursor where it was (in the keyword input), so nothing typed is cut short.
          onMouseDown={(event) => event.preventDefault()}
          onClick={(event) => {
            event.stopPropagation();
            onRemove();
          }}
          className="inline-flex size-4.5 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted transition-colors hover:bg-line hover:text-ink focus-visible:bg-line focus-visible:text-ink focus-visible:outline-none"
        >
          <CloseIcon className="size-3" />
        </button>
      ) : null}
    </span>
  );
}
