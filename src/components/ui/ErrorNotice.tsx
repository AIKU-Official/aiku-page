import clsx from "clsx";
import type { ReactNode } from "react";

const boxClassName = "rounded-control bg-danger-soft px-4 py-3 text-small text-danger";

/**
 * An error from the server, said plainly in a red box. The one look for
 * errors. `actions` are the buttons that answer it, under the message.
 */
export function ErrorNotice({
  children,
  actions,
  className,
}: {
  children: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  if (!actions) {
    return (
      <p role="alert" className={clsx(boxClassName, className)}>
        {children}
      </p>
    );
  }
  return (
    <div role="alert" className={clsx(boxClassName, "grid gap-3", className)}>
      <p>{children}</p>
      <div className="flex flex-wrap gap-2">{actions}</div>
    </div>
  );
}
