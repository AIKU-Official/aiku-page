import clsx from "clsx";
import type { ReactNode } from "react";

import { ButtonLink } from "@/components/ui/Button";

/** The card of a message or a short form that stands alone on its page. */
export const noticeCardClassName = "mx-auto grid w-full max-w-[520px] card p-7 max-sm:p-5";

/**
 * A short message in a card with the way on, for pages a visitor cannot use yet and for what a
 * form came to: one `action`, or the buttons of its own. With a `title` that is what is said first.
 */
export function Notice({
  title,
  status = false,
  action,
  actions,
  children,
}: {
  title?: string;
  /** The message is news: a screen reader says it as it appears. */
  status?: boolean;
  children?: string;
} & (
  | { action: { href: string; label: string }; actions?: undefined }
  | { action?: undefined; actions: ReactNode }
)) {
  return (
    <div className={clsx(noticeCardClassName, "gap-4")}>
      <div role={status ? "status" : undefined}>
        {title ? <h2 className="text-subheading">{title}</h2> : null}
        {children ? (
          <p className={clsx("text-muted", title && "mt-1 text-small")}>{children}</p>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-2">
        {action ? (
          <ButtonLink href={action.href} variant="dark" size="sm">
            {action.label}
          </ButtonLink>
        ) : (
          actions
        )}
      </div>
    </div>
  );
}
