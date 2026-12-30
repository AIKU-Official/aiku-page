import "server-only";

import type { PostgrestError } from "@supabase/supabase-js";

import { emailToLoginId } from "@/lib/auth/login-id";
import { ActionError } from "@/lib/result";
import { Repository } from "@/lib/supabase/repository";
import { unwrap } from "@/lib/supabase/unwrap";

import type { ChangePayload } from "./changes";
import {
  type Batch,
  HISTORY_PAGE,
  type HistoryPage,
  type LogEntry,
  revertBlocked,
} from "./history";
import { refusalWords } from "./refusals";
import { rowsHidden } from "./table-policy";

type RejectedLogin = { user_id: string; email: string | null };

/**
 * The changes made to the database as it is: those of the canvas, and the history of these
 * and of every command's, which can be undone. For the root alone.
 */
export class ChangeRepository extends Repository {
  /**
   * Applies the canvas's pending changes in one database transaction, all of them or none,
   * and answers how many. An AIKU ID login whose sign-up request was deleted (rejected) is
   * removed with it, as the old rejection did, which frees the ID.
   */
  async apply(changes: readonly ChangePayload[], memberId: string): Promise<number> {
    if (changes.some((change) => rowsHidden(change.table))) {
      throw new ActionError("이 표는 직접 수정할 수 없습니다.");
    }
    const rejected = await this.rejectedLogins(changes);
    const { applied } = this.kept(
      await this.db.rpc("admin_apply_batch", { p_changes: [...changes], p_member: memberId }),
    ) as { applied: number };
    await this.removeLogins(rejected);
    return Number(applied);
  }

  /** Undoes one save: every row it wrote goes back as it was, all or nothing. Answers how many. */
  async revert(batchId: string, memberId: string): Promise<number> {
    const entries = this.rows(
      await this.db
        .from("admin_change_log")
        .select("table_name, op, old_row, new_row")
        .eq("batch_id", batchId),
    ) as LogEntry[];
    const blocked = revertBlocked(entries);
    if (blocked) throw new ActionError(blocked);
    const { undone } = this.kept(
      await this.db.rpc("admin_revert_batch", { p_batch: batchId, p_member: memberId }),
    ) as { undone: number };
    return undone;
  }

  /**
   * One page (from 0) of the saves from the canvas and the commands, newest
   * first, with every row they wrote. A page past the end is the last one.
   */
  async page(wanted = 0): Promise<HistoryPage> {
    const { count, error } = await this.db
      .from("admin_change_batches")
      .select("id", { count: "exact", head: true });
    if (error) throw error;
    const total = count ?? 0;
    const page = Math.min(wanted, Math.max(0, Math.ceil(total / HISTORY_PAGE) - 1));
    const batches = this.rows(
      await this.db
        .from("admin_change_batches")
        .select(
          "id, created_at, reverts, member:members(name), entries:admin_change_log(id, table_name, op, old_row, new_row)",
        )
        .order("created_at", { ascending: false })
        .order("id")
        .order("id", { referencedTable: "admin_change_log", ascending: true })
        .range(page * HISTORY_PAGE, (page + 1) * HISTORY_PAGE - 1),
    ) as unknown as Omit<Batch, "undone" | "revertsAt">[];

    // A change and its undo may be on different pages, so both are looked up.
    const reverted = batches.flatMap((batch) => batch.reverts ?? []);
    const [undos, originals] = await Promise.all([
      this.db
        .from("admin_change_batches")
        .select("reverts")
        .in(
          "reverts",
          batches.map((batch) => batch.id),
        ),
      this.db.from("admin_change_batches").select("id, created_at").in("id", reverted),
    ]);
    const undone = new Set(this.rows(undos).map((row) => row.reverts));
    const savedAt = new Map(this.rows(originals).map((row) => [row.id, row.created_at]));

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

  /** What a change answered; a refusal of the database is said in words for the admin. */
  private kept(answer: { data: unknown; error: PostgrestError | null }): unknown {
    if (!answer.error) return answer.data;
    const words = refusalWords(answer.error);
    throw words ? new ActionError(words) : answer.error;
  }

  /** The accounts whose sign-up requests these changes delete. */
  private async rejectedLogins(changes: readonly ChangePayload[]): Promise<RejectedLogin[]> {
    const accounts = changes
      .filter((change) => change.op === "delete" && change.table === "member_signup_requests")
      .map((change) => String(change.key?.user_id ?? ""));
    if (!accounts.length) return [];
    return this.rows(
      await this.db.from("member_signup_requests").select("user_id, email").in("user_id", accounts),
    );
  }

  /** Deletes the AIKU ID logins among them. */
  private async removeLogins(rejected: readonly RejectedLogin[]): Promise<void> {
    if (!rejected.length) return;
    // Not the login of someone who is a member now: their request was only tidied away.
    const links = unwrap(
      await this.db
        .from("member_accounts")
        .select("user_id")
        .in(
          "user_id",
          rejected.map((login) => login.user_id),
        ),
    );
    const linked = new Set(links?.map((link) => link.user_id));
    for (const { user_id, email } of rejected) {
      if (emailToLoginId(email) && !linked.has(user_id)) {
        await this.db.auth.admin.deleteUser(user_id);
      }
    }
  }
}
