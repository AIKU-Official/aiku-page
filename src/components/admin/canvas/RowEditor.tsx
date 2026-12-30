"use client";

import { useState } from "react";

import { Button } from "@/components/ui/Button";
import { CloseIcon } from "@/components/ui/icons";
import type { DisplayRow } from "@/lib/admin/changes";
import { changedColumns, draftOf, type RowDraft } from "@/lib/admin/row-draft";
import type { Row, SchemaColumn, SchemaTable } from "@/lib/admin/schema-types";
import { STORAGE_COLUMNS } from "@/lib/admin/table-policy";
import { uploadFiles } from "@/lib/admin/upload";

import { RowField } from "./RowField";

/**
 * The fields of one row, typed by column: pickers for columns pointing at
 * other tables, uploads for Storage paths, JSON and lists as text. "변경
 * 담기" adds only the fields that changed to the pending changes.
 */
export function RowEditor({
  table,
  entry,
  editable,
  onSave,
  onDelete,
  onClose,
}: {
  table: SchemaTable;
  entry: DisplayRow;
  editable: boolean;
  onSave: (patch: Row) => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<RowDraft>(() => draftOf(table.columns, entry.row));
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState<string | null>(null);
  const isNew = entry.state === "new";
  const deleted = entry.state === "deleted";
  const locked = !editable || deleted;

  const stage = () => {
    try {
      const patch = changedColumns(table.columns, entry.row, draft);
      setError(null);
      if (Object.keys(patch).length) onSave(patch);
    } catch (problem) {
      setError((problem as Error).message);
    }
  };

  const upload = async (column: SchemaColumn, files: FileList | null) => {
    const rule = STORAGE_COLUMNS[table.name]?.[column.name];
    if (!rule || !files?.length) return;
    const entityId = String(entry.row[rule.entity] ?? draft[rule.entity] ?? "");
    if (!entityId) {
      setError(`${rule.entity} 값을 먼저 정해야 파일을 업로드할 수 있습니다.`);
      return;
    }
    setUploading(column.name);
    try {
      const paths = await uploadFiles(
        rule.scope,
        entityId,
        [...files].map((file) => ({ file, kind: rule.kind })),
        () => {},
      );
      setDraft((current) => ({
        ...current,
        [column.name]: rule.many
          ? [current[column.name], ...paths].filter(Boolean).join(", ")
          : paths[0],
      }));
      setError(null);
    } catch (problem) {
      setError((problem as Error).message);
    } finally {
      setUploading(null);
    }
  };

  return (
    <section className="grid content-start gap-4 rounded-card border border-line bg-surface-soft/60 p-4 lg:sticky lg:top-0">
      <header className="flex items-center justify-between gap-3">
        <p className="text-small font-semibold text-ink">
          {isNew ? "새 행" : deleted ? "삭제 예정인 행" : "행 편집"}
        </p>
        <button
          type="button"
          aria-label="편집 닫기"
          onClick={onClose}
          className="inline-flex size-8 items-center justify-center rounded-full text-muted hover:bg-surface hover:text-ink"
        >
          <CloseIcon className="size-4" />
        </button>
      </header>
      {deleted ? (
        <p className="rounded-control bg-danger-soft px-3 py-2 text-small text-danger">
          DB 업데이트 시 삭제됩니다. 복원하려면 하단 도구 막대의 실행 취소를 누르세요.
        </p>
      ) : null}

      <div className="grid max-h-[55dvh] gap-3 overflow-y-auto pr-1">
        {table.columns.map((column) => (
          <RowField
            key={column.name}
            column={column}
            value={draft[column.name] ?? ""}
            held={entry.row[column.name]}
            disabled={
              locked ||
              (column.primaryKey && !isNew) ||
              (column.primaryKey && column.kind === "uuid")
            }
            storage={Boolean(STORAGE_COLUMNS[table.name]?.[column.name])}
            uploading={uploading === column.name}
            onUpload={(files) => upload(column, files)}
            onChange={(text) => setDraft((current) => ({ ...current, [column.name]: text }))}
          />
        ))}
      </div>

      {error ? (
        <p role="alert" className="rounded-control bg-danger-soft px-3 py-2 text-small text-danger">
          {error}
        </p>
      ) : null}

      {!locked ? (
        <div className="flex gap-2">
          <Button
            variant="dark"
            size="sm"
            fullWidthOnMobile={false}
            onClick={stage}
            disabled={Boolean(uploading)}
            className="flex-1"
          >
            변경 담기
          </Button>
          <Button
            variant="secondary"
            size="sm"
            fullWidthOnMobile={false}
            onClick={onDelete}
            className="text-danger"
          >
            {isNew ? "추가 취소" : "삭제"}
          </Button>
        </div>
      ) : null}
    </section>
  );
}
