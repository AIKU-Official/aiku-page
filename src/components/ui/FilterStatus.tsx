import type { ReactNode } from "react";

/** The line under a page's filters: what is being shown, and while something is chosen, the way back to everything. */
export function FilterStatus({
  children,
  active,
  onReset,
  action,
}: {
  children: ReactNode;
  active: boolean;
  onReset: () => void;
  /** A control of the list at the line's right end, such as the "+" that adds to it. */
  action?: ReactNode;
}) {
  return (
    <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-small text-muted">
      <p aria-live="polite">{children}</p>
      {active ? (
        <button
          type="button"
          onClick={onReset}
          className="cursor-pointer font-semibold text-green-800 underline-offset-4 hover:underline"
        >
          필터 초기화
        </button>
      ) : null}
      {action ? <span className="-my-1 ml-auto inline-flex">{action}</span> : null}
    </div>
  );
}
