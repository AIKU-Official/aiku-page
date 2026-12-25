import "server-only";

import { unwrap } from "@/lib/actions/admin-action";
import type { SessionKind } from "@/lib/activity/calendar";
import type { createAdminClient } from "@/lib/supabase/admin-client";

/** One thing a member has to do, about one session. */
export type Todo = {
  /** The session's id, kind and that kind's name. */
  session: string;
  kind: SessionKind;
  kind_label: string;
  number: number | null;
  /** "12회", or an event's name. */
  title: string;
  /** ISO date it is held. */
  date: string;
} & (
  | /** A coming talk of theirs (its id) without slides. */ { type: "slides"; talk: string }
  | /** A session or event of the coming seven days. */ { type: "session" }
);

/** What the member has to do now, most pressing first: worked out by the database (member_todos), the same as `aiku todo list`. */
export async function loadTodos(
  db: ReturnType<typeof createAdminClient>,
  memberId: string,
): Promise<Todo[]> {
  return (unwrap(await db.rpc("member_todos", { p_member: memberId })) ?? []) as Todo[];
}
