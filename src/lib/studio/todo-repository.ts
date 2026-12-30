import "server-only";

import { Repository } from "@/lib/supabase/repository";
import { unwrap } from "@/lib/supabase/unwrap";

import type { Todo } from "./types";

/** What members have to do, worked out by the database (member_todos), the same as `aiku todo list`. */
export class TodoRepository extends Repository {
  /** What the member has to do now, most pressing first. */
  async ofMember(memberId: string): Promise<Todo[]> {
    return (unwrap(await this.db.rpc("member_todos", { p_member: memberId })) ?? []) as Todo[];
  }
}
