import { describe, expect, it } from "vitest";

import { changedColumns, draftOf, isLongField, newRow, parseField } from "./row-draft";
import type { ColumnKind, SchemaColumn } from "./schema-types";

const column = (
  name: string,
  kind: ColumnKind,
  rest: Partial<SchemaColumn> = {},
): SchemaColumn => ({
  name,
  kind,
  format: kind,
  required: false,
  hasDefault: false,
  primaryKey: false,
  references: null,
  ...rest,
});
const columns = [
  column("title", "text"),
  column("rank", "integer"),
  column("tags", "array"),
  column("extra", "json"),
  column("held_on", "date"),
];
const row = { title: "A", rank: 1, tags: ["x", "y"], extra: { a: 1 }, held_on: null };

describe("a row's fields", () => {
  it("read back as they were are no change", () => {
    expect(changedColumns(columns, row, draftOf(columns, row), false)).toEqual({});
  });

  it("hold only the columns that changed, in their own types", () => {
    const draft = {
      ...draftOf(columns, row),
      rank: "2.7",
      tags: "x, , z",
      held_on: " 2027-01-02 ",
    };
    expect(changedColumns(columns, row, draft, false)).toEqual({
      rank: 2,
      tags: ["x", "z"],
      held_on: "2027-01-02",
    });
  });

  it("leave a new row's blanks to their defaults", () => {
    const typed = [columns[0], columns[1], columns[4]];
    const draft = { ...draftOf(typed, {}), rank: "3" };
    expect(changedColumns(typed, {}, draft, true)).toEqual({ rank: 3 });
  });

  it("say what does not fit", () => {
    expect(() => parseField(columns[1], "둘")).toThrow("rank: 숫자를 입력하세요.");
    expect(() => parseField(columns[3], "{")).toThrow("extra: JSON 형식이 올바르지 않습니다.");
  });
});

describe("isLongField", () => {
  it("is for JSON and for the texts that are written at length", () => {
    expect(isLongField(columns[3])).toBe(true);
    expect(isLongField(column("one_line", "text"))).toBe(true);
    expect(isLongField(columns[0])).toBe(false);
  });
});

describe("newRow", () => {
  it("fills in a generated key alone", () => {
    const table = {
      name: "t",
      readOnly: false,
      rowsHidden: false,
      primaryKey: ["id"],
      rowCount: 0,
      columns: [column("id", "uuid", { primaryKey: true, hasDefault: true }), ...columns],
    };
    expect(Object.keys(newRow(table))).toEqual(["id"]);
  });
});
