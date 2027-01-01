import "server-only";

import { PublicRepository } from "@/lib/supabase/repository";

import { type Meetings, meetingsOf } from "./meetings";

/** When each program meets, which anyone may read. */
export class MeetingRepository extends PublicRepository {
  async all(): Promise<Meetings> {
    return meetingsOf(
      this.rows(
        await this.db
          .from("session_kind_days")
          .select("kind, in_vacation, weekday, starts_at, ends_at"),
      ),
    );
  }
}
