import type { ReactNode } from "react";

/** The small round button beside a schedule's heading that brings the present back into view: 이번 주, 다음 회차. */
export function JumpButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-full border border-line px-3 py-1 text-label font-semibold whitespace-nowrap text-body hover:bg-surface-soft"
    >
      {children}
    </button>
  );
}
