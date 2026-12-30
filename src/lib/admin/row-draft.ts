import { formatValue } from "./changes";
import type { Json, Row, SchemaColumn, SchemaTable } from "./schema-types";

// A row of the canvas while it is typed in: each field as text, and what of it is a change.
// Pure, safe to import anywhere.

/** Column name → what its field holds. */
export type RowDraft = Record<string, string>;

const toText = (column: SchemaColumn, value: Json | undefined) =>
  column.kind === "json" && value !== null && value !== undefined
    ? JSON.stringify(value, null, 2)
    : formatValue(value);

export const draftOf = (columns: readonly SchemaColumn[], row: Row): RowDraft =>
  Object.fromEntries(columns.map((column) => [column.name, toText(column, row[column.name])]));

/** What a blank field stands for: no value, or an empty one where a text or a list must have some. */
const blankOf = ({ kind, nullable }: SchemaColumn): Json => {
  if (!nullable && kind === "text") return "";
  return !nullable && kind === "array" ? [] : null;
};

/**
 * Text typed in a field, read back as the column's type. Throws a Korean message when it does
 * not fit.
 */
export function parseField(column: SchemaColumn, text: string): Json {
  if (text.trim() === "") return blankOf(column);
  switch (column.kind) {
    case "boolean":
      return text === "true";
    case "integer":
    case "number": {
      const value = Number(text);
      if (Number.isNaN(value)) throw new Error(`${column.name}: 숫자를 입력하세요.`);
      return column.kind === "integer" ? Math.trunc(value) : value;
    }
    case "json":
      try {
        return JSON.parse(text) as Json;
      } catch {
        throw new Error(`${column.name}: JSON 형식이 올바르지 않습니다.`);
      }
    case "array":
      return text
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean);
    case "text":
      return text;
    default:
      return text.trim();
  }
}

/**
 * The columns a draft changes in `row`: a field that reads as it did is left alone, whatever
 * the column holds, and so a new row leaves the blank ones to their defaults. Throws as
 * parseField does.
 */
export function changedColumns(columns: readonly SchemaColumn[], row: Row, draft: RowDraft): Row {
  const patch: Row = {};
  for (const column of columns) {
    const text = draft[column.name] ?? "";
    const before = row[column.name];
    if (text === toText(column, before)) continue;
    const value = parseField(column, text);
    if (JSON.stringify(value) !== JSON.stringify(before ?? null)) patch[column.name] = value;
  }
  return patch;
}

/**
 * The choices of a true or false column's field. A blank one is there where it means something:
 * the default of a new row (`value` undefined), or no value where the column may have none.
 */
export function booleanChoices(column: SchemaColumn, value: Json | undefined) {
  const blank =
    value === undefined && column.hasDefault
      ? "기본값"
      : column.nullable
        ? "없음"
        : value === undefined
          ? "선택하세요"
          : null;
  return [
    ...(blank ? [{ value: "", label: blank }] : []),
    { value: "true", label: "true" },
    { value: "false", label: "false" },
  ];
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
