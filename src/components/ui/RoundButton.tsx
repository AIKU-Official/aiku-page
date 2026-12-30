import clsx from "clsx";
import Link from "next/link";
import type { ReactNode } from "react";

/**
 * The small round button of the Dashboard and 운영자: 오늘, 다음 회차, 캘린더
 * 구독, 다가오는 일정, 초기화, and 업로드 on the member's own row. With `href` it is a link that looks the same.
 */
export function RoundButton({
  className,
  children,
  ...target
}: {
  className?: string;
  children: ReactNode;
} & ({ onClick: () => void; disabled?: boolean; href?: undefined } | { href: string })) {
  const classes = clsx(
    "inline-flex items-center gap-1 rounded-full border border-line bg-surface px-3 py-1 text-label font-semibold whitespace-nowrap text-body transition-colors hover:bg-surface-soft disabled:pointer-events-none disabled:opacity-50",
    className,
  );
  return target.href === undefined ? (
    <button type="button" onClick={target.onClick} disabled={target.disabled} className={classes}>
      {children}
    </button>
  ) : (
    <Link href={target.href} className={classes}>
      {children}
    </Link>
  );
}
