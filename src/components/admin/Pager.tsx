"use client";

import { Button } from "@/components/ui/Button";

/** "11–20 / 33" with 이전 and 다음, under any list the admin page shows in pages; nothing when one page holds it all. */
export function Pager({
  page,
  size,
  total,
  busy = false,
  onPage,
}: {
  /** The page shown, from 0. */
  page: number;
  size: number;
  total: number;
  /** Another page is on its way. */
  busy?: boolean;
  onPage: (page: number) => void;
}) {
  if (total <= size && page === 0) return null;
  const last = Math.max(0, Math.ceil(total / size) - 1);
  return (
    <div className="flex items-center justify-between text-small text-muted">
      <span className="tabular-nums">
        {page * size + 1}–{Math.min(total, (page + 1) * size)} / {total}
      </span>
      <div className="flex gap-2">
        <Button
          variant="secondary"
          size="sm"
          fullWidthOnMobile={false}
          disabled={busy || page === 0}
          onClick={() => onPage(page - 1)}
        >
          이전
        </Button>
        <Button
          variant="secondary"
          size="sm"
          fullWidthOnMobile={false}
          disabled={busy || page >= last}
          onClick={() => onPage(page + 1)}
        >
          다음
        </Button>
      </div>
    </div>
  );
}
