import clsx from "clsx";
import type { ReactNode } from "react";

import { ButtonLink } from "@/components/ui/Button";
import { ArrowRightIcon, ArrowUpRightIcon } from "@/components/ui/icons";

export type NoticeAction = { href: string; label: string };

/**
 * A card that announces something on a schedule, as the recruiting round and
 * a coming AIKUTHON are: a badge with the countdown, the pencil of those who
 * keep it, a title, a line or two, and one button across from them (below on
 * phones). A button to another site opens with ↗, one on aiku.kr with →.
 */
export function NoticeCard({
  label,
  badge,
  countdown,
  manage,
  title,
  children,
  action,
  className,
}: {
  /** What the section is, for screen readers ("모집 안내"). */
  label: string;
  badge: ReactNode;
  countdown: string | null;
  /** The pencil and "+" of those who may edit it. */
  manage?: ReactNode;
  title: ReactNode;
  children: ReactNode;
  action: NoticeAction | null;
  /** Grid placement only. */
  className?: string;
}) {
  const external = action ? /^https?:\/\//.test(action.href) : false;
  return (
    <section
      aria-label={label}
      className={clsx(
        "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-8 overflow-hidden card bg-linear-to-br from-green-50 to-surface p-10 max-lg:grid-cols-1 max-sm:gap-5 max-sm:p-5",
        className,
      )}
    >
      <div>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <NoticeBadge countdown={countdown}>{badge}</NoticeBadge>
          {manage}
        </div>
        <h2 className="mt-4">{title}</h2>
        <div className="mt-3 max-w-[640px] text-muted">{children}</div>
      </div>
      {action ? (
        <ButtonLink href={action.href} variant="dark" fullWidthOnMobile={false}>
          {action.label}
          {external ? (
            <ArrowUpRightIcon className="size-4" />
          ) : (
            <ArrowRightIcon className="size-4" />
          )}
        </ButtonLink>
      ) : null}
    </section>
  );
}

/** Where something announced stands ("참가 신청 중 · 마감 12일 전"), as its card's badge. */
export function NoticeBadge({
  countdown,
  children,
}: {
  countdown: string | null;
  children: ReactNode;
}) {
  return (
    <span className="inline-flex h-8 items-center gap-2 rounded-full bg-surface px-3 text-label text-green-800 ring-1 ring-green-500/30 ring-inset">
      <span aria-hidden="true" className="size-1.5 rounded-full bg-green-500" />
      {children}
      {countdown ? (
        <>
          <span aria-hidden="true">·</span>
          <span className="font-semibold">{countdown}</span>
        </>
      ) : null}
    </span>
  );
}
