import clsx from "clsx";
import type { ReactNode } from "react";

/** The small round button of the Dashboard's schedules: 이번 주, 다음 회차, and 업로드 on the member's own row. */
export function RoundButton({
  onClick,
  className,
  children,
}: {
  onClick: () => void;
  className?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={clsx(
        "inline-flex items-center gap-1 rounded-full border border-line bg-surface px-3 py-1 text-label font-semibold whitespace-nowrap text-body hover:bg-surface-soft",
        className,
      )}
    >
      {children}
    </button>
  );
}
