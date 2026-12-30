import type { ReactNode } from "react";

/**
 * The top of a 운영자 tab, and of 리크루팅, under the page's hero: what is shown, its
 * controls beside the name, and what chooses it at the right.
 */
export function ManageHead({
  title,
  beside,
  aside,
}: {
  title: string;
  beside?: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <div className="mb-8 flex items-end justify-between gap-8 max-lg:flex-col max-lg:items-stretch max-lg:gap-6 max-sm:mb-6">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <h2 className="text-heading text-ink">{title}</h2>
        {beside}
      </div>
      {aside}
    </div>
  );
}
