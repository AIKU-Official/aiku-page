import { describe, expect, it } from "vitest";

import {
  booleanChoices,
  changedColumns,
  draftOf,
  isLongField,
  newRow,
  parseField,
} from "./row-draft";
import type { ColumnKind, Json, SchemaColumn } from "./schema-types";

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
  nullable: false,
  primaryKey: false,
  references: null,
  ...rest,
});
const columns = [
  column("title", "text"),
  column("rank", "integer"),
  column("tags", "array"),
  column("extra", "json"),
  column("held_on", "date", { nullable: true }),
];
const row = { title: "A", rank: 1, tags: ["x", "y"], extra: { a: 1 }, held_on: null };

describe("a row's fields", () => {
  it("read back as they were are no change", () => {
    expect(changedColumns(columns, row, draftOf(columns, row))).toEqual({});
  });

  it("leave what holds no value alone when another field changes", () => {
    const kinds: ColumnKind[] = ["text", "boolean", "array", "json", "integer", "date", "uuid"];
    const empty = kinds.map((kind) => column(kind, kind, { nullable: true }));
    const nothing = Object.fromEntries(kinds.map((kind) => [kind, null]));
    expect(changedColumns(empty, nothing, draftOf(empty, nothing))).toEqual({});
    expect(changedColumns(empty, nothing, { ...draftOf(empty, nothing), text: "B" })).toEqual({
      text: "B",
    });
  });

  it("hold no value once emptied, or an empty one where there must be some", () => {
    const emptied = (kind: ColumnKind, value: Json, nullable: boolean) =>
      changedColumns([column("it", kind, { nullable })], { it: value }, { it: " " }).it;
    expect(emptied("text", "A", true)).toBeNull();
    expect(emptied("text", "A", false)).toBe("");
    expect(emptied("array", ["x"], true)).toBeNull();
    expect(emptied("array", ["x"], false)).toEqual([]);
    expect(emptied("boolean", true, true)).toBeNull();
  });

  it("hold only the columns that changed, in their own types", () => {
    const draft = {
      ...draftOf(columns, row),
      rank: "2.7",
      tags: "x, , z",
      held_on: " 2027-01-02 ",
    };
    expect(changedColumns(columns, row, draft)).toEqual({
      rank: 2,
      tags: ["x", "z"],
      held_on: "2027-01-02",
    });
  });

  it("leave a new row's blanks to their defaults", () => {
    const typed = [...columns, column("counts_points", "boolean", { hasDefault: true })];
    const draft = { ...draftOf(typed, {}), rank: "3" };
    expect(changedColumns(typed, {}, draft)).toEqual({ rank: 3 });
    expect(changedColumns(typed, {}, { ...draft, counts_points: "false" })).toEqual({
      rank: 3,
      counts_points: false,
    });
  });

  it("say what does not fit", () => {
    expect(() => parseField(columns[1], "둘")).toThrow("rank: 숫자를 입력하세요.");
    expect(() => parseField(columns[3], "{")).toThrow("extra: JSON 형식이 올바르지 않습니다.");
  });
});

describe("booleanChoices", () => {
  const blank = (rest: Partial<SchemaColumn>, value?: Json) =>
    booleanChoices(column("it", "boolean", rest), value).find((choice) => !choice.value)?.label;

  it("offers a blank only where it means something", () => {
    expect(blank({}, false)).toBeUndefined();
    expect(blank({ hasDefault: true }, false)).toBeUndefined();
    expect(blank({ nullable: true }, null)).toBe("없음");
    expect(blank({ hasDefault: true })).toBe("기본값");
    expect(blank({})).toBe("선택하세요");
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
