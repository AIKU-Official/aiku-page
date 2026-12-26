"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { getHistoryPage, revertBatch } from "@/actions/db-admin";
import { Pager } from "@/components/admin/Pager";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyNotice } from "@/components/ui/EmptyNotice";
import { ErrorNotice } from "@/components/ui/ErrorNotice";
import { Pill } from "@/components/ui/Pill";
import {
  type Batch,
  formatSavedAt,
  HISTORY_PAGE,
  type HistoryPage,
  OP_WORDS,
  revertBlocked,
  summarize,
  viewEntry,
} from "@/lib/admin/history";
import { runOp, useCan } from "@/lib/ops/client";

/** What is busy while the whole history is being cleared, in place of a batch's id. */
const CLEARING = "clear";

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
  const can = useCan();
  // What 모두 비우기 would clear, once asked.
  const [clearing, setClearing] = useState<{ count: number; from: string } | null>(null);
  // An older page, while one is shown.
  const [older, setOlder] = useState<HistoryPage | null>(null);
  const [turning, setTurning] = useState(false);
  const [pageError, setPageError] = useState<string | null>(null);
  const { page, total, batches } = older ?? first;

  const turnTo = async (wanted: number) => {
    setPageError(null);
    if (wanted > 0) {
      setTurning(true);
      const result = await getHistoryPage(wanted);
      setTurning(false);
      if (!result.ok) return setPageError(result.message);
      setOlder(result.data);
    } else {
      setOlder(null);
    }
    section.current?.scrollIntoView({ behavior: "smooth" });
  };

  const askClear = async () => {
    setPageError(null);
    setBusy(CLEARING);
    const plan = await runOp<{ count: number; from: string }>("history.clear", { dry_run: true });
    setBusy(null);
    if (plan.ok) setClearing(plan.data);
    else setPageError(plan.message);
  };
  const clear = async () => {
    setClearing(null);
    setBusy(CLEARING);
    const result = await runOp("history.clear", {});
    setBusy(null);
    if (!result.ok) return setPageError(result.message);
    setOlder(null);
    router.refresh();
  };

  const revert = async (batch: Batch) => {
    setAsking(null);
    setBusy(batch.id);
    setErrors(({ [batch.id]: _, ...rest }) => rest);
    const result = await revertBatch(batch.id);
    setBusy(null);
    if (!result.ok) {
      setErrors((current) => ({ ...current, [batch.id]: result.message }));
      return;
    }
    // The undo is a new change, at the top of the first page.
    setOlder(null);
    router.refresh();
  };

  return (
    <section
      ref={section}
      className="site-container grid scroll-mt-14 gap-5 py-12 max-sm:py-8"
      aria-labelledby="change-history-title"
    >
      <div className="flex items-end justify-between gap-6">
        <div className="grid gap-1">
          <h2 id="change-history-title" className="text-heading text-ink">
            변경 기록
          </h2>
          <p className="text-small text-muted">
            DB 업데이트, 사이트, 명령으로 바꾼 기록입니다. 되돌리면 그때 바뀐 행이 모두 그 전으로
            돌아갑니다.
          </p>
        </div>
        {total > 0 && can("history:write") ? (
          <Button
            variant="secondary"
            size="sm"
            fullWidthOnMobile={false}
            disabled={busy !== null}
            onClick={() => void askClear()}
          >
            {busy === CLEARING ? "확인하는 중…" : "모두 비우기"}
          </Button>
        ) : null}
      </div>

      {batches.length === 0 ? (
        <EmptyNotice>아직 기록이 없습니다.</EmptyNotice>
      ) : (
        <ol className="grid gap-3">
          {batches.map((batch) => {
            return (
              <li key={batch.id} className="card">
                <details className="group">
                  <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-4 gap-y-2 px-5 py-4 max-sm:px-4">
                    <div className="grid min-w-0 flex-1 gap-1">
                      <p className="flex flex-wrap items-center gap-2 text-small">
                        <span className="font-semibold text-ink tabular-nums">
                          {formatSavedAt(batch.created_at)}
                        </span>
                        <span className="text-muted">{batch.member?.name ?? "알 수 없음"}</span>
                        {batch.reverts ? (
                          <Pill>
                            되돌린 변경
                            {batch.revertsAt ? ` · ${formatSavedAt(batch.revertsAt)}` : ""}
                          </Pill>
                        ) : null}
                        {batch.undone ? (
                          <Pill tone="bg-amber-100 text-amber-800">되돌림</Pill>
                        ) : null}
                      </p>
                      <p className="truncate font-mono text-label text-muted">
                        {summarize(batch.entries)}
                      </p>
                    </div>
                    {batch.undone ? null : revertBlocked(batch.entries) ? (
                      <span className="text-label text-muted" title={revertBlocked(batch.entries)!}>
                        되돌릴 수 없음
                      </span>
                    ) : (
                      <Button
                        variant="secondary"
                        size="sm"
                        fullWidthOnMobile={false}
                        disabled={busy !== null}
                        onClick={(event) => {
                          // A button inside <summary> would also open the details.
                          event.preventDefault();
                          setAsking(batch);
                        }}
                      >
                        {busy === batch.id ? "되돌리는 중…" : "되돌리기"}
                      </Button>
                    )}
                  </summary>

                  {errors[batch.id] ? (
                    <ErrorNotice className="mx-5 mb-4 max-sm:mx-4">{errors[batch.id]}</ErrorNotice>
                  ) : null}

                  <ul className="grid gap-2 border-t border-soft-line px-5 py-4 text-small max-sm:px-4">
                    {batch.entries.map((entry) => {
                      const view = viewEntry(entry);
                      return (
                        <li key={view.id} className="grid gap-1">
                          <p className="flex flex-wrap items-baseline gap-x-2">
                            <span className="font-mono text-label text-muted">{view.table}</span>
                            <span className="font-semibold text-ink">{OP_WORDS[view.op]}</span>
                            <span className="min-w-0 truncate text-body">{view.label}</span>
                          </p>
                          {view.changes.map((change) => (
                            <p
                              key={change.column}
                              className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 pl-3 text-label"
                            >
                              <span className="font-mono text-muted">{change.column}</span>
                              <span className="min-w-0 break-words">
                                <span className="text-muted line-through">
                                  {change.before || "비어 있음"}
                                </span>
                                {" → "}
                                <span className="text-ink">{change.after || "비어 있음"}</span>
                              </span>
                            </p>
                          ))}
                        </li>
                      );
                    })}
                  </ul>
                </details>
              </li>
            );
          })}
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

      {clearing ? (
        <ConfirmDialog
          title="변경 기록을 모두 비울까요?"
          confirmLabel="모두 비우기"
          tone="danger"
          onConfirm={() => void clear()}
          onCancel={() => setClearing(null)}
        >
          {`${clearing.from}부터의 기록 ${clearing.count}건이 영구히 사라집니다. 지금까지 바꾼 내용은 그대로 남지만, 다시는 되돌릴 수 없습니다.`}
        </ConfirmDialog>
      ) : null}
      {asking ? (
        <ConfirmDialog
          title="이 변경을 되돌릴까요?"
          confirmLabel="되돌리기"
          onConfirm={() => void revert(asking)}
          onCancel={() => setAsking(null)}
        >
          <p>
            {formatSavedAt(asking.created_at)}에 바뀐 행을 모두 그 전으로 돌립니다. 누르는 순간 운영
            데이터베이스와 사이트에 바로 반영됩니다. 되돌린 것도 기록에 남아 다시 되돌릴 수
            있습니다.
          </p>
          <p className="mt-2 font-mono text-label text-body">{summarize(asking.entries)}</p>
        </ConfirmDialog>
      ) : null}
    </section>
  );
}
