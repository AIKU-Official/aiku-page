import clsx from "clsx";
import type { ReactNode } from "react";

/** A round button that is an icon alone, quiet until the cursor is on it: "+", a pencil, "×", "<" and ">". */
export function IconButton({
  label,
  title,
  disabled,
  className,
  onClick,
  children,
}: {
  /** What it does, for a screen reader. */
  label: string;
  /** Said on hover, where the icon alone does not say enough. */
  title?: string;
  disabled?: boolean;
  /** Its place in the row. */
  className?: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={title}
      disabled={disabled}
      onClick={onClick}
      className={clsx(
        "inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted transition-colors hover:bg-ink/6 hover:text-ink disabled:pointer-events-none disabled:opacity-35",
        className,
      )}
    >
      {children}
    </button>
  );
}
