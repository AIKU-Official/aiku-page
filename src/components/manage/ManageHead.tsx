import type { ReactNode } from "react";

import { Eyebrow } from "@/components/ui/Eyebrow";

/** The top of every 운영자 page: what it is, its controls beside the name, and what chooses the list at the right. */
export function ManageHead({
  eyebrow = "운영자",
  title,
  beside,
  aside,
}: {
  eyebrow?: string;
  title: string;
  beside?: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <div className="mb-10 flex items-end justify-between gap-8 max-lg:flex-col max-lg:items-stretch max-lg:gap-6 max-sm:mb-8">
      <div>
        <Eyebrow>{eyebrow}</Eyebrow>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <h1 className="text-title leading-tight">{title}</h1>
          {beside}
        </div>
      </div>
      {aside}
    </div>
  );
}
