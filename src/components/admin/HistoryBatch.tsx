import { Button } from "@/components/ui/Button";
import { ErrorNotice } from "@/components/ui/ErrorNotice";
import { Pill } from "@/components/ui/Pill";
import {
  type Batch,
  formatSavedAt,
  OP_WORDS,
  revertBlocked,
  summarize,
  viewEntry,
} from "@/lib/admin/history";

/** One save of the change history: when, who and what; opened, every row it changed. */
export function HistoryBatch({
  batch,
  undoing,
  disabled,
  error,
  onUndo,
}: {
  batch: Batch;
  /** This one is being undone; `disabled` while any is. */
  undoing: boolean;
  disabled: boolean;
  /** Why it could not be undone. */
  error?: string;
  onUndo: () => void;
}) {
  const blocked = revertBlocked(batch.entries);
  return (
    <li className="card">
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
              {batch.undone ? <Pill tone="bg-amber-100 text-amber-800">되돌림</Pill> : null}
            </p>
            <p className="truncate font-mono text-label text-muted">{summarize(batch.entries)}</p>
          </div>
          {batch.undone ? null : blocked ? (
            <span className="text-label text-muted" title={blocked}>
              되돌릴 수 없음
            </span>
          ) : (
            <Button
              variant="secondary"
              size="sm"
              fullWidthOnMobile={false}
              disabled={disabled}
              onClick={(event) => {
                // A button inside <summary> would also open the details.
                event.preventDefault();
                onUndo();
              }}
            >
              {undoing ? "되돌리는 중…" : "되돌리기"}
            </Button>
          )}
        </summary>

        {error ? <ErrorNotice className="mx-5 mb-4 max-sm:mx-4">{error}</ErrorNotice> : null}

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
}
