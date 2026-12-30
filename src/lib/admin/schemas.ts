import { z } from "zod";

// What the admin canvas sends -------------------------------------------------

export const tableNameSchema = z.string().regex(/^[a-z_]+$/, "표 이름이 올바르지 않습니다.");

/** A column of another table that a column points at. */
export const referenceSchema = z.object({
  table: tableNameSchema,
  column: z.string().regex(/^[a-z_]+$/),
});

const rowSchema = z.record(z.string().regex(/^[a-z_0-9]+$/), z.any());

/** The pending changes, in the order they were made. */
export const changesSchema = z
  .array(
    z.discriminatedUnion("op", [
      z.object({ op: z.literal("insert"), table: tableNameSchema, values: rowSchema }),
      z.object({
        op: z.literal("update"),
        table: tableNameSchema,
        key: rowSchema,
        values: rowSchema,
      }),
      z.object({ op: z.literal("delete"), table: tableNameSchema, key: rowSchema }),
    ]),
  )
  .min(1, "반영할 변경 사항이 없습니다.")
  .max(500, "한 번에 500개까지 반영할 수 있습니다.");
