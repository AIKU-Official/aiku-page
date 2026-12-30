import { buttonClassName } from "@/components/ui/Button";
import { RedoIcon, UndoIcon } from "@/components/ui/icons";

/** DB 업데이트, undo, redo and 취소, floating at the bottom of the canvas. */
export function ChangeToolbar({
  pending,
  canUndo,
  canRedo,
  busy,
  onUndo,
  onRedo,
  onDiscard,
  onCommit,
}: {
  pending: number;
  canUndo: boolean;
  canRedo: boolean;
  busy: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onDiscard: () => void;
  onCommit: () => void;
}) {
  const iconButton =
    "inline-flex size-10 items-center justify-center rounded-control text-body transition-colors hover:bg-surface-soft hover:text-ink disabled:pointer-events-none disabled:opacity-50";
  return (
    <div
      role="toolbar"
      aria-label="변경 사항"
      className="absolute bottom-6 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-[14px] border border-line bg-surface p-1.5 shadow-(--shadow-menu) max-sm:bottom-4"
    >
      <button
        type="button"
        aria-label="실행 취소"
        title="실행 취소 (⌘Z)"
        disabled={!canUndo || busy}
        onClick={onUndo}
        className={iconButton}
      >
        <UndoIcon className="size-[1.125rem]" />
      </button>
      <button
        type="button"
        aria-label="다시 실행"
        title="다시 실행 (⇧⌘Z)"
        disabled={!canRedo || busy}
        onClick={onRedo}
        className={iconButton}
      >
        <RedoIcon className="size-[1.125rem]" />
      </button>
      <span className="mx-1 h-6 w-px bg-line" aria-hidden="true" />
      <button
        type="button"
        disabled={!pending || busy}
        onClick={onDiscard}
        className="inline-flex h-10 items-center rounded-control px-3.5 text-small font-semibold whitespace-nowrap text-body transition-colors hover:bg-surface-soft hover:text-ink disabled:pointer-events-none disabled:opacity-50"
      >
        취소
      </button>
      <button
        type="button"
        disabled={!pending || busy}
        onClick={onCommit}
        className={buttonClassName({ variant: "dark", size: "sm", fullWidthOnMobile: false })}
      >
        {busy ? "업데이트 중…" : "DB 업데이트"}
        {pending && !busy ? (
          <span className="rounded-full bg-surface/20 px-1.5 text-label tabular-nums">
            {pending}
          </span>
        ) : null}
      </button>
    </div>
  );
}
