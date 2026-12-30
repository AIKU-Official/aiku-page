import { describe, expect, it } from "vitest";

import { readTable } from "./schema-description";

describe("readTable", () => {
  const table = readTable("members", {
    required: ["id", "name", "generation_id"],
    properties: {
      id: {
        format: "uuid",
        type: "string",
        default: "gen_random_uuid()",
        description: "Note:\nThis is a Primary Key.<pk/>",
      },
      name: { format: "text", type: "string" },
      generation_id: {
        format: "uuid",
        type: "string",
        description:
          "Note:\nThis is a Foreign Key to `generations.id`.<fk table='generations' column='id'/>",
      },
      tags: { format: "text[]", type: "array" },
      joined_at: { format: "timestamp with time zone", type: "string" },
    },
  });
  const column = (name: string) => table.columns.find((entry) => entry.name === name);

  it("reads keys and what a column points at", () => {
    expect(table.primaryKey).toEqual(["id"]);
    expect(table.readOnly).toBe(false);
    expect(column("generation_id")?.references).toEqual({ table: "generations", column: "id" });
    expect(column("name")?.references).toBeNull();
  });

  it("asks for a value only where the database has none of its own", () => {
    expect(column("name")?.required).toBe(true);
    expect(column("id")?.required).toBe(false);
    expect(column("tags")?.required).toBe(false);
  });

  it("knows which columns may hold no value", () => {
    expect(table.columns.filter(({ nullable }) => nullable).map(({ name }) => name)).toEqual([
      "tags",
      "joined_at",
    ]);
  });

  it("tells the kinds of values apart", () => {
    expect(table.columns.map(({ kind }) => kind)).toEqual([
      "uuid",
      "text",
      "uuid",
      "array",
      "timestamp",
    ]);
  });

  it("only shows a view, and hides the rows of a table that holds secrets", () => {
    const view = readTable("member_point_entries", {
      properties: { points: { format: "integer", type: "integer" } },
    });
    expect(view).toMatchObject({ readOnly: true, rowsHidden: false });
    expect(readTable("member_student_ids", { properties: {} }).rowsHidden).toBe(true);
  });
});
