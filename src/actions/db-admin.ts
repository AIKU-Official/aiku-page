"use server";

import { z } from "zod";

import { ActionError, adminAction, unwrap } from "@/lib/actions/admin-action";
import type { ActionResult } from "@/lib/actions/result";
import { type HistoryPage, type LogEntry, revertBlocked } from "@/lib/admin/history";
import { loadHistory } from "@/lib/admin/history.server";
import { loadSchema } from "@/lib/admin/schema";
import type { Json, Row } from "@/lib/admin/schema-types";
import { LABEL_COLUMNS, rowsHidden } from "@/lib/admin/table-policy";
import { emailToLoginId } from "@/lib/auth/login-id";
import { CONTENT_KINDS } from "@/lib/cache/content-paths";
import { allRows } from "@/lib/supabase/all-rows";

// Server side of the admin canvas and of the change history, both on /admin, for
// roots only. Every action goes through adminAction, which checks the admin session
// before anything runs.

const tableSchema = z.string().regex(/^[a-z_]+$/, "표 이름이 올바르지 않습니다.");

async function knownTable(name: string) {
  const table = (await loadSchema()).find((candidate) => candidate.name === name);
  if (!table) throw new ActionError("존재하지 않는 표입니다.");
  return table;
}

/** The rows of one table, for its panel. Tables holding secrets send none. */
export async function getTableRows(input: unknown): Promise<ActionResult<Row[]>> {
  return adminAction({ schema: tableSchema, input, root: true }, async (name, db) => {
    const table = await knownTable(name);
    if (table.rowsHidden) return { message: "", data: [] };
    const rows = await allRows((from, to) => {
      let query = db
        .from(name as never)
        .select("*")
        .range(from, to);
      for (const column of table.primaryKey) query = query.order(column as never);
      return query;
    });
    return { message: "", data: rows as Row[] };
  });
}

export type RowOption = { value: Json; label: string };

/** Choices for a column that points at another table: key and a readable label. */
export async function getRowOptions(input: unknown): Promise<ActionResult<RowOption[]>> {
  return adminAction(
    {
      schema: z.object({ table: tableSchema, column: z.string().regex(/^[a-z_]+$/) }),
      input,
      root: true,
    },
    async ({ table: name, column }, db) => {
      const table = await knownTable(name);
      if (table.rowsHidden) return { message: "", data: [] };
      const label = LABEL_COLUMNS.find((candidate) =>
        table.columns.some((c) => c.name === candidate),
      );
      const columns = [...new Set([column, ...(label ? [label] : [])])].join(", ");
      const rows = (await allRows((from, to) => {
        let query = db
          .from(name as never)
          .select(columns)
          .range(from, to);
        for (const key of table.primaryKey) query = query.order(key as never);
        return query;
      })) as Row[];
      const options = rows
        .map((row) => ({
          value: row[column] ?? null,
          label: label ? String(row[label] ?? "") : String(row[column]),
        }))
        .sort((a, b) => a.label.localeCompare(b.label, "ko"));
      return { message: "", data: options };
    },
  );
}

const rowSchema = z.record(z.string().regex(/^[a-z_0-9]+$/), z.any());
const changesSchema = z
  .array(
    z.discriminatedUnion("op", [
      z.object({ op: z.literal("insert"), table: tableSchema, values: rowSchema }),
      z.object({ op: z.literal("update"), table: tableSchema, key: rowSchema, values: rowSchema }),
      z.object({ op: z.literal("delete"), table: tableSchema, key: rowSchema }),
    ]),
  )
  .min(1, "반영할 변경 사항이 없습니다.")
  .max(500, "한 번에 500개까지 반영할 수 있습니다.");

// Messages for the database's refusals, shown to the admin as they are.
const DB_MESSAGES: { match: RegExp; message: (detail: string) => string }[] = [
  {
    match: /ADMIN_ROW_NOT_FOUND/,
    message: () => "편집 중 변경되었거나 삭제된 행이 있습니다. 새로고침한 후 다시 시도해 주세요.",
  },
  { match: /ADMIN_TABLE_NOT_ALLOWED/, message: () => "이 표는 직접 수정할 수 없습니다." },
  {
    match: /violates foreign key constraint/,
    message: (d) => `다른 표가 이 행을 가리키고 있거나, 가리키는 행이 없습니다. (${d})`,
  },
  { match: /duplicate key value/, message: (d) => `같은 값을 가진 행이 이미 있습니다. (${d})` },
  {
    match: /null value in column "([^"]+)"/,
    message: (d) => `필수 칸이 비어 있습니다: ${/column "([^"]+)"/.exec(d)?.[1] ?? ""}`,
  },
  { match: /violates check constraint/, message: (d) => `허용되지 않는 값이 있습니다. (${d})` },
  {
    match: /invalid input syntax|invalid input value/,
    message: (d) => `값의 형식이 맞지 않습니다. (${d})`,
  },
  {
    match: /ADMIN_REVERT_STALE/,
    message: () => "이후 다시 변경된 행이 있어 되돌릴 수 없습니다. 그 변경을 먼저 되돌리세요.",
  },
  { match: /ADMIN_ALREADY_REVERTED/, message: () => "이미 되돌린 변경입니다." },
  {
    match: /SESSION_NUMBER_REQUIRED/,
    message: () =>
      "DeepIntoDeep, Momentum, Seminar에는 번호가 있는 회차(12회)만 입력할 수 있습니다. OT나 개강총회 같은 행사는 Networking Day의 일정으로 등록해 주세요.",
  },
  {
    match: /SEASON_NAME_FORMAT/,
    message: () =>
      "시즌 이름은 26-1, 26-여름, 26-2, 26-겨울 형식으로 입력해 주세요. 2026-S, 26-W 형식도 사용할 수 있습니다.",
  },
];

/** Throws the database's refusal as a message for the admin when it is a known one. */
function throwDbError(error: { message: string; details?: string | null }): never {
  const detail = [error.message, error.details].filter(Boolean).join(" ");
  const known = DB_MESSAGES.find(({ match }) => match.test(detail));
  if (known) throw new ActionError(known.message(detail));
  throw error;
}

/**
 * Applies the canvas's pending changes in one database transaction: all of
 * them or none. Afterwards the public pages are rebuilt, and an AIKU ID login
 * whose sign-up request was deleted (rejected) is removed with it, as the old
 * rejection did, which frees the ID.
 */
export async function commitChanges(input: unknown): Promise<ActionResult<{ applied: number }>> {
  return adminAction(
    { schema: changesSchema, input, root: true, revalidate: [...CONTENT_KINDS] },
    async (changes, db, session) => {
      if (changes.some((change) => rowsHidden(change.table))) {
        throw new ActionError("이 표는 직접 수정할 수 없습니다.");
      }
      const rejected = changes
        .filter((change) => change.op === "delete" && change.table === "member_signup_requests")
        .map((change) => String((change as { key: Row }).key.user_id ?? ""));
      const rejectedLogins = rejected.length
        ? ((unwrap(
            await db
              .from("member_signup_requests")
              .select("user_id, email")
              .in("user_id", rejected),
          ) ?? []) as { user_id: string; email: string }[])
        : [];

      const { data, error } = await db.rpc("admin_apply_batch", {
        p_changes: changes as Json,
        p_member: session.memberId,
      });
      if (error) throwDbError(error);

      // Not the login of someone who is a member now: their request was only tidied away.
      const linked = new Set(
        rejectedLogins.length
          ? unwrap(await db.from("member_accounts").select("user_id").in("user_id", rejected))?.map(
              (row) => row.user_id,
            )
          : [],
      );
      for (const row of rejectedLogins) {
        if (emailToLoginId(row.email) && !linked.has(row.user_id)) {
          await db.auth.admin.deleteUser(row.user_id);
        }
      }
      const applied = Number((data as { applied: number }).applied);
      return { message: `${applied}건을 DB에 반영했습니다.`, data: { applied } };
    },
  );
}

/** One page (from 0) of the change history, for the list's 이전 and 다음. */
export async function getHistoryPage(input: unknown): Promise<ActionResult<HistoryPage>> {
  return adminAction(
    { schema: z.number().int().min(0).max(100_000), input, root: true },
    async (page, db) => ({
      message: "",
      data: await loadHistory(db, page),
    }),
  );
}

/** Undoes one save: every row it wrote goes back as it was, all or nothing. */
export async function revertBatch(input: unknown): Promise<ActionResult> {
  return adminAction(
    { schema: z.string().uuid(), input, root: true, revalidate: [...CONTENT_KINDS] },
    async (batch, db, session) => {
      const entries = unwrap(
        await db.from("admin_change_log").select("table_name, op, old_row").eq("batch_id", batch),
      ) as LogEntry[] | null;
      const blocked = revertBlocked(entries ?? []);
      if (blocked) throw new ActionError(blocked);
      const { data, error } = await db.rpc("admin_revert_batch", {
        p_batch: batch,
        p_member: session.memberId,
      });
      if (error) throwDbError(error);
      return { message: `${(data as { undone: number }).undone}건을 되돌렸습니다.` };
    },
  );
}
