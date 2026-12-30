"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { getHistoryPage, revertBatch } from "@/actions/db-admin";
import { Pager } from "@/components/admin/Pager";
import { ClearHistory } from "@/components/admin/ClearHistory";
import { HistoryBatch } from "@/components/admin/HistoryBatch";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyNotice } from "@/components/ui/EmptyNotice";
import { ErrorNotice } from "@/components/ui/ErrorNotice";
import {
  type Batch,
  formatSavedAt,
  HISTORY_PAGE,
  type HistoryPage,
  summarize,
} from "@/lib/admin/history";
import { answerOf } from "@/lib/result";

/**
 * The saves from the canvas and the commands, HISTORY_PAGE at a time: when,
 * who, what changed, and a way to undo one. The page brings the newest ones
 * (`first`), so they follow every save; older ones are fetched when asked for.
 * Undoing asks first, like DB 업데이트, because it also writes to the live
 * database at once.
 */
export function ChangeHistory({ first }: { first: HistoryPage }) {
  const router = useRouter();
  const [asking, setAsking] = useState<Batch | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const section = useRef<HTMLElement>(null);
  // An older page, while one is shown.
  const [older, setOlder] = useState<HistoryPage | null>(null);
  const [turning, setTurning] = useState(false);
  const [pageError, setPageError] = useState<string | null>(null);
  const { page, total, batches } = older ?? first;

  /** Reads the newest page again: what was changed is told there. */
  const reload = () => {
    setOlder(null);
    router.refresh();
  };

  const turnTo = async (wanted: number) => {
    setPageError(null);
    if (wanted > 0) {
      setTurning(true);
      const result = await answerOf(getHistoryPage(wanted));
      setTurning(false);
      if (!result.ok) return setPageError(result.message);
      setOlder(result.data);
    } else {
      setOlder(null);
    }
    section.current?.scrollIntoView({ behavior: "smooth" });
  };

  const revert = async (batch: Batch) => {
    setAsking(null);
    setBusy(batch.id);
    setErrors(({ [batch.id]: _, ...rest }) => rest);
    const result = await answerOf(revertBatch(batch.id));
    setBusy(null);
    if (!result.ok) {
      setErrors((current) => ({ ...current, [batch.id]: result.message }));
      return;
    }
    // The undo is a new change, at the top of the first page.
    reload();
  };

  return (
    <section
      ref={section}
      className="site-container grid scroll-mt-20 gap-5 py-12"
      aria-labelledby="change-history-title"
    >
      <div>
        <div className="flex flex-wrap items-center gap-4">
          <h2 id="change-history-title" className="text-heading text-ink">
            변경 기록
          </h2>
          <span className="text-small text-muted tabular-nums">{total}건</span>
          <ClearHistory total={total} onCleared={reload} />
        </div>
        <p className="mt-2 text-small text-muted">
          사이트, 명령, DB에서 변경한 기록입니다. 되돌리면 해당 변경의 모든 행이 이전 상태로
          복원됩니다.
        </p>
      </div>

      {batches.length === 0 ? (
        <EmptyNotice>변경 기록이 없습니다.</EmptyNotice>
      ) : (
        <ol className="grid gap-3">
          {batches.map((batch) => (
            <HistoryBatch
              key={batch.id}
              batch={batch}
              undoing={busy === batch.id}
              disabled={busy !== null}
              error={errors[batch.id]}
              onUndo={() => setAsking(batch)}
            />
          ))}
        </ol>
      )}
      <Pager
        page={page}
        size={HISTORY_PAGE}
        total={total}
        busy={turning || busy !== null}
        onPage={(wanted) => void turnTo(wanted)}
      />
      {pageError ? <ErrorNotice>{pageError}</ErrorNotice> : null}

      {asking ? (
        <ConfirmDialog
          title="이 변경을 되돌리시겠습니까?"
          confirmLabel="되돌리기"
          onConfirm={() => void revert(asking)}
          onCancel={() => setAsking(null)}
        >
          <p>
            {formatSavedAt(asking.created_at)}에 변경된 행을 모두 이전 상태로 복원합니다. 운영
            데이터베이스와 사이트에 즉시 반영되며, 되돌린 내역도 기록에 남아 다시 되돌릴 수
            있습니다.
          </p>
          <p className="mt-2 font-mono text-label text-body">{summarize(asking.entries)}</p>
        </ConfirmDialog>
      ) : null}
    </section>
  );
}
