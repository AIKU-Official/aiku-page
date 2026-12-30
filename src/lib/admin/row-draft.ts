import { formatValue } from "./changes";
import type { Json, Row, SchemaColumn, SchemaTable } from "./schema-types";

// A row of the canvas while it is typed in: each field as text, and what of it is a change.
// Pure, safe to import anywhere.

/** Column name → what its field holds. */
export type RowDraft = Record<string, string>;

const toText = (column: SchemaColumn, value: Json | undefined) =>
  column.kind === "json" && value !== null && value !== undefined
    ? JSON.stringify(value, null, 2)
    : column.kind === "boolean"
      ? String(Boolean(value))
      : formatValue(value);

export const draftOf = (columns: readonly SchemaColumn[], row: Row): RowDraft =>
  Object.fromEntries(columns.map((column) => [column.name, toText(column, row[column.name])]));

/** Text typed in a field, read back as the column's type. Throws a Korean message when it does not fit. */
export function parseField(column: SchemaColumn, text: string): Json {
  const blank = text.trim() === "";
  switch (column.kind) {
    case "boolean":
      return text === "true";
    case "integer":
    case "number": {
      if (blank) return null;
      const value = Number(text);
      if (Number.isNaN(value)) throw new Error(`${column.name}: 숫자를 입력하세요.`);
      return column.kind === "integer" ? Math.trunc(value) : value;
    }
    case "json":
      if (blank) return null;
      try {
        return JSON.parse(text) as Json;
      } catch {
        throw new Error(`${column.name}: JSON 형식이 올바르지 않습니다.`);
      }
    case "array":
      return blank
        ? []
        : text
            .split(",")
            .map((item) => item.trim())
            .filter(Boolean);
    case "text":
      return text;
    default:
      return blank ? null : text.trim();
  }
}

/**
 * The columns a draft changes in `row`. A new row leaves untouched blank columns to their
 * defaults. Throws as parseField does.
 */
export function changedColumns(
  columns: readonly SchemaColumn[],
  row: Row,
  draft: RowDraft,
  isNew: boolean,
): Row {
  const patch: Row = {};
  for (const column of columns) {
    const value = parseField(column, draft[column.name] ?? "");
    const before = row[column.name];
    const unchanged = JSON.stringify(value ?? null) === JSON.stringify(before ?? null);
    if (unchanged || (isNew && before === undefined && (value === null || value === ""))) continue;
    patch[column.name] = value;
  }
  return patch;
}

const LONG_TEXT = /markdown|description|bio|summary|one_line|tagline|headline|reason|note/;

/** Whether a column's field takes several lines. */
export const isLongField = ({ kind, name }: SchemaColumn) =>
  kind === "json" || (kind === "text" && LONG_TEXT.test(name));

/** A new row's values: a generated uuid key is filled in at once, so that new rows can point at each other. */
export const newRow = (table: SchemaTable): Row =>
  Object.fromEntries(
    table.columns
      .filter((column) => column.primaryKey && column.kind === "uuid" && column.hasDefault)
      .map((column) => [column.name, crypto.randomUUID()]),
  );
