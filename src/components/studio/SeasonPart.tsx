import type { ReactNode } from "react";

/** One part of a season's page under its own heading, a step below the season's name. */
export function SeasonPart({
  title,
  action,
  children,
}: {
  title: string;
  /** A control at the heading's right. */
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="grid gap-4 max-sm:gap-3">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-[1.5rem] leading-[1.3] font-bold tracking-[-0.025em] text-ink max-sm:text-[1.3125rem]">
          {title}
        </h3>
        {action}
      </div>
      {children}
    </div>
  );
}
