"use client";

import clsx from "clsx";
import { useRef, useState } from "react";

import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { fieldLabelClassName } from "@/components/ui/fields";
import { storageDownloadUrl } from "@/lib/storage/file-url";
import { uploadProblem } from "@/lib/storage/keys";
import { objectParticle } from "@/lib/ui/korean";

/** "820KB", "3.4MB". */
const fileSize = (bytes: number) =>
  bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))}KB`
    : `${(bytes / 1024 / 1024).toFixed(1)}MB`;

type SavedFile = { id: string; path: string; name: string; bytes: number | null };

/**
 * A form's PDFs: the saved ones less those taken down (`drop`), and the ones picked
 * (`added`), which go up when the form is saved. 삭제 asks first. Up to `limit`
 * files; at the limit there is nowhere to add another.
 */
export function PdfField({
  label,
  noun = "발표자료",
  saved,
  drop,
  added,
  limit,
  tooMany,
  disabled = false,
  invalid = false,
  onChange,
  onError,
}: {
  label: string;
  /** What the files are called when it asks about one: 발표자료, 강의자료. */
  noun?: string;
  saved: SavedFile[];
  drop: string[];
  added: File[];
  limit: number;
  /** Said when more are picked than `limit`. */
  tooMany: string;
  disabled?: boolean;
  invalid?: boolean;
  onChange: (change: { drop?: string[]; added?: File[] }) => void;
  onError: (message: string | null) => void;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  // The PDF whose 삭제 was pressed, until that is confirmed.
  const [removing, setRemoving] = useState<{
    name: string;
    saved: boolean;
    remove: () => void;
  } | null>(null);
  const kept = saved.filter((file) => !drop.includes(file.id));
  const count = kept.length + added.length;

  const pick = (files: FileList | null) => {
    onError(null);
    const picked = [...(files ?? [])];
    for (const file of picked) {
      const problem = uploadProblem(file.name, file.size, "presentation");
      if (problem) return onError(problem);
    }
    if (count + picked.length > limit) return onError(tooMany);
    onChange({ added: [...added, ...picked] });
  };

  return (
    <>
      <span className={fieldLabelClassName}>{label}</span>
      {count ? (
        <ul className="grid gap-1.5">
          {kept.map((file) => (
            <FileRow
              key={file.id}
              name={file.name}
              href={storageDownloadUrl(file.path, file.name)}
              size={file.bytes}
              disabled={disabled}
              onRemove={() =>
                setRemoving({
                  name: file.name,
                  saved: true,
                  remove: () => onChange({ drop: [...drop, file.id] }),
                })
              }
            />
          ))}
          {added.map((file, index) => (
            <FileRow
              key={`${index}:${file.name}`}
              name={file.name}
              size={file.size}
              note="저장 시 업로드"
              disabled={disabled}
              onRemove={() =>
                setRemoving({
                  name: file.name,
                  saved: false,
                  remove: () => onChange({ added: added.filter((_, i) => i !== index) }),
                })
              }
            />
          ))}
        </ul>
      ) : null}
      {count < limit ? (
        <button
          type="button"
          disabled={disabled}
          data-invalid={invalid || undefined}
          onClick={() => fileInput.current?.click()}
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            pick(event.dataTransfer.files);
          }}
          className={clsx(
            "cursor-pointer rounded-control border border-dashed px-4 text-small transition-colors disabled:cursor-not-allowed disabled:opacity-60",
            // Under files already there it is only the way to add another.
            count ? "py-3" : "py-7",
            dragging
              ? "border-green-500 bg-green-50 text-ink"
              : "border-line-strong text-muted hover:border-ink/40 hover:text-ink",
            "data-invalid:border-danger data-invalid:text-danger",
          )}
        >
          PDF를 여기에 끌어 놓거나 클릭하여 선택하세요
        </button>
      ) : null}
      <input
        ref={fileInput}
        type="file"
        accept="application/pdf,.pdf"
        multiple={limit > 1}
        className="sr-only"
        tabIndex={-1}
        aria-label={`${noun} PDF 파일`}
        onChange={(event) => {
          pick(event.target.files);
          event.target.value = "";
        }}
      />
      {removing ? (
        <ConfirmDialog
          title={`${noun}${objectParticle(noun)} 삭제하시겠습니까?`}
          confirmLabel="삭제"
          tone="danger"
          onCancel={() => setRemoving(null)}
          onConfirm={() => {
            removing.remove();
            setRemoving(null);
          }}
        >
          <span className="font-semibold break-all text-ink">{removing.name}</span>
          <br />
          {removing.saved
            ? "저장 시 이 파일은 삭제되며 복원할 수 없습니다. 저장 전까지는 유지됩니다."
            : "선택한 파일을 목록에서 제외합니다. 아직 업로드되지 않은 파일입니다."}
        </ConfirmDialog>
      ) : null}
    </>
  );
}

/** One PDF in the form: its name (a download once saved), size, and 삭제 to take it down. */
function FileRow({
  name,
  href,
  size,
  note,
  disabled,
  onRemove,
}: {
  name: string;
  href?: string;
  size: number | null;
  note?: string;
  disabled: boolean;
  onRemove: () => void;
}) {
  return (
    <li className="flex min-h-11 items-center gap-3 rounded-control border border-line px-3 text-small">
      {href ? (
        <a
          href={href}
          className="min-w-0 flex-1 truncate text-ink underline-offset-4 hover:underline"
        >
          {name}
        </a>
      ) : (
        <span className="min-w-0 flex-1 truncate text-ink">{name}</span>
      )}
      {note ? <span className="shrink-0 text-muted max-sm:hidden">{note}</span> : null}
      {size ? <span className="shrink-0 text-muted tabular-nums">{fileSize(size)}</span> : null}
      <button
        type="button"
        disabled={disabled}
        onClick={onRemove}
        className="shrink-0 cursor-pointer font-medium text-danger underline-offset-4 hover:underline disabled:pointer-events-none disabled:opacity-50"
      >
        삭제
      </button>
    </li>
  );
}
