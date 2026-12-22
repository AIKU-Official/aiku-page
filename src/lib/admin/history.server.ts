import "server-only";

import { type AdminDb, unwrap } from "@/lib/actions/admin-action";

import { type Batch, HISTORY_PAGE, type HistoryPage } from "./history";
import { rowsHidden } from "./table-policy";

/**
 * One page (from 0) of the saves from the canvas and the commands, newest
 * first, with every row they wrote. A page past the end is the last one.
 * Server only and not an action: callers check the admin first.
 */
export async function loadHistory(db: AdminDb, wanted = 0): Promise<HistoryPage> {
  const { count, error } = await db
    .from("admin_change_batches")
    .select("id", { count: "exact", head: true });
  if (error) throw error;
  const total = count ?? 0;
  const page = Math.min(wanted, Math.max(0, Math.ceil(total / HISTORY_PAGE) - 1));
  const rows = unwrap(
    await db
      .from("admin_change_batches")
      .select(
        "id, created_at, reverts, member:members(name), entries:admin_change_log(id, table_name, op, old_row, new_row)",
      )
      .order("created_at", { ascending: false })
      .order("id")
      .order("id", { referencedTable: "admin_change_log", ascending: true })
      .range(page * HISTORY_PAGE, (page + 1) * HISTORY_PAGE - 1),
  ) as unknown as Omit<Batch, "undone" | "revertsAt">[] | null;
  const batches = rows ?? [];

  // A change and its undo may be on different pages, so both are looked up.
  const reverted = batches.flatMap((batch) => batch.reverts ?? []);
  const [undos, originals] = await Promise.all([
    db
      .from("admin_change_batches")
      .select("reverts")
      .in(
        "reverts",
        batches.map((batch) => batch.id),
      ),
    db.from("admin_change_batches").select("id, created_at").in("id", reverted),
  ]);
  const undone = new Set((unwrap(undos) ?? []).map((row) => row.reverts));
  const savedAt = new Map((unwrap(originals) ?? []).map((row) => [row.id, row.created_at]));

  return {
    page,
    total,
    batches: batches.map((batch) => ({
      ...batch,
      undone: undone.has(batch.id),
      revertsAt: (batch.reverts && savedAt.get(batch.reverts)) || null,
      // Rows of secret tables (student ID hashes) stay in the database for undo
      // but are never sent to the browser.
      entries: batch.entries.map((entry) =>
        rowsHidden(entry.table_name) ? { ...entry, old_row: null, new_row: null } : entry,
      ),
    })),
  };
}
