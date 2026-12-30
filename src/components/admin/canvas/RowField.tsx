"use client";

import clsx from "clsx";
import { useEffect, useState } from "react";

import { getRowOptions } from "@/actions/db-admin";
import { formatValue } from "@/lib/admin/changes";
import { booleanChoices, isLongField } from "@/lib/admin/row-draft";
import type { Json, RowOption, SchemaColumn } from "@/lib/admin/schema-types";
import { type ActionResult, answerOf } from "@/lib/result";

const fieldClassName =
  "w-full rounded-control border border-line bg-surface px-3 text-small text-ink outline-none focus:border-line-strong disabled:bg-surface-soft disabled:text-muted";

/** One column of a row being edited, in the field its type asks for; what is typed is text. */
export function RowField({
  column,
  value,
  held,
  disabled,
  storage,
  uploading,
  onUpload,
  onChange,
}: {
  column: SchemaColumn;
  value: string;
  /** What the row holds there before this is typed; undefined in a new row. */
  held: Json | undefined;
  disabled: boolean;
  /** Holds files, so it can be uploaded to. */
  storage: boolean;
  uploading: boolean;
  onUpload: (files: FileList | null) => void;
  onChange: (text: string) => void;
}) {
  const id = `field-${column.name}`;
  const hint = column.required ? "필수" : column.hasDefault ? "비우면 기본값" : "";
  return (
    <div className="grid gap-1">
      <label htmlFor={id} className="flex items-baseline justify-between gap-2">
        <span className="font-mono text-label font-semibold text-ink">{column.name}</span>
        <span className="text-label text-muted">
          {column.format}
          {hint ? ` · ${hint}` : ""}
        </span>
      </label>
      {column.references ? (
        <ReferencePicker
          id={id}
          column={column}
          value={value}
          disabled={disabled}
          onChange={onChange}
        />
      ) : column.kind === "boolean" ? (
        <select
          id={id}
          value={value}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
          className={clsx(fieldClassName, "h-9")}
        >
          {booleanChoices(column, held).map((choice) => (
            <option key={choice.value} value={choice.value}>
              {choice.label}
            </option>
          ))}
        </select>
      ) : isLongField(column) ? (
        <textarea
          id={id}
          value={value}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
          rows={column.name === "markdown" ? 10 : 3}
          className={clsx(
            fieldClassName,
            "py-2 font-[inherit]",
            column.kind === "json" && "font-mono text-label",
          )}
        />
      ) : (
        <input
          id={id}
          type={
            column.kind === "date"
              ? "date"
              : column.kind === "integer" || column.kind === "number"
                ? "number"
                : "text"
          }
          value={value}
          disabled={disabled}
          placeholder={column.kind === "array" ? "쉼표로 구분" : undefined}
          onChange={(event) => onChange(event.target.value)}
          className={clsx(fieldClassName, "h-9")}
        />
      )}
      {storage && !disabled ? (
        <label className="inline-flex w-fit cursor-pointer items-center gap-2 text-label font-semibold text-green-800">
          <input
            type="file"
            className="sr-only"
            multiple={column.kind === "array"}
            onChange={(event) => onUpload(event.target.files)}
          />
          {uploading ? "업로드 중…" : "파일 업로드"}
        </label>
      ) : null}
    </div>
  );
}

/** A picker for a column pointing at another table, labelled by that table's name or title. */
function ReferencePicker({
  id,
  column,
  value,
  disabled,
  onChange,
}: {
  id: string;
  column: SchemaColumn;
  value: string;
  disabled: boolean;
  onChange: (text: string) => void;
}) {
  const [read, setRead] = useState<ActionResult<RowOption[]> | null>(null);
  const target = column.references!;

  useEffect(() => {
    let cancelled = false;
    void answerOf(getRowOptions({ table: target.table, column: target.column })).then((result) => {
      if (!cancelled) setRead(result);
    });
    return () => {
      cancelled = true;
    };
  }, [target.table, target.column]);

  const options = read?.ok ? read.data : [];
  const known = options.some((option) => formatValue(option.value) === value);
  return (
    <>
      <select
        id={id}
        value={value}
        disabled={disabled || !read?.ok}
        onChange={(event) => onChange(event.target.value)}
        className={clsx(fieldClassName, "h-9")}
      >
        <option value="">
          {read === null ? "불러오는 중…" : column.required ? "선택하세요" : "없음"}
        </option>
        {value && read && !known ? <option value={value}>{value}</option> : null}
        {options.map((option) => (
          <option key={formatValue(option.value)} value={formatValue(option.value)}>
            {option.label || formatValue(option.value)}
          </option>
        ))}
      </select>
      {read && !read.ok ? (
        <p role="alert" className="text-label text-danger">
          {read.message}
        </p>
      ) : null}
    </>
  );
}
