"use server";

import { z } from "zod";

import { adminAction } from "@/lib/actions/admin-action";
import { Reply } from "@/lib/actions/run-action";
import { ChangeRepository } from "@/lib/admin/change-repository";
import type { HistoryPage } from "@/lib/admin/history";
import type { Row, RowOption } from "@/lib/admin/schema-types";
import { changesSchema, referenceSchema, tableNameSchema } from "@/lib/admin/schemas";
import { TableRepository } from "@/lib/admin/table-repository";
import { CONTENT_KINDS } from "@/lib/cache/content-paths";
import type { ActionResult } from "@/lib/result";

// What the root may ask of the admin canvas and of the change history, both on /admin.
// Every action goes through adminAction, which checks the admin session before
// anything runs.

/** The rows of one table, for its panel. Tables holding secrets send none. */
export async function getTableRows(input: unknown): Promise<ActionResult<Row[]>> {
  return adminAction({ schema: tableNameSchema, input, root: true }, (table) =>
    new TableRepository().rowsOf(table),
  );
}

/** Choices for a column that points at another table: key and a readable label. */
export async function getRowOptions(input: unknown): Promise<ActionResult<RowOption[]>> {
  return adminAction({ schema: referenceSchema, input, root: true }, ({ table, column }) =>
    new TableRepository().options(table, column),
  );
}

/** Applies the canvas's pending changes, all of them or none, and rebuilds the public pages. */
export async function commitChanges(input: unknown): Promise<ActionResult<{ applied: number }>> {
  return adminAction(
    { schema: changesSchema, input, root: true, revalidate: CONTENT_KINDS },
    async (changes, { memberId }) => {
      const applied = await new ChangeRepository().apply(changes, memberId);
      return new Reply(`${applied}건을 DB에 반영했습니다.`, { applied });
    },
  );
}

/** One page (from 0) of the change history, for the list's 이전 and 다음. */
export async function getHistoryPage(input: unknown): Promise<ActionResult<HistoryPage>> {
  return adminAction({ schema: z.number().int().min(0).max(100_000), input, root: true }, (page) =>
    new ChangeRepository().page(page),
  );
}

/** Undoes one save, all or nothing, and rebuilds the public pages. */
export async function revertBatch(input: unknown): Promise<ActionResult> {
  return adminAction(
    { schema: z.string().uuid(), input, root: true, revalidate: CONTENT_KINDS },
    async (batch, { memberId }) => {
      const undone = await new ChangeRepository().revert(batch, memberId);
      return new Reply(`${undone}건을 되돌렸습니다.`, undefined);
    },
  );
}
