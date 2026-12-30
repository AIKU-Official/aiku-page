import "server-only";

import { Repository } from "@/lib/supabase/repository";
import { unwrap } from "@/lib/supabase/unwrap";

const DAY = 24 * 60 * 60 * 1000;

/** What the database needs done every day, whoever visits (api/cron/keepalive). */
export class UpkeepRepository extends Repository {
  /** Asks the database for something, which is all it takes for Supabase not to pause it. */
  async touch(): Promise<void> {
    unwrap(await this.db.from("seasons").select("id", { count: "exact", head: true }));
  }

  /** Deletes the login attempts of more than a day ago. */
  async pruneLoginAttempts(): Promise<void> {
    unwrap(
      await this.db
        .from("login_attempts")
        .delete()
        .lt("created_at", new Date(Date.now() - DAY).toISOString()),
    );
  }
}
