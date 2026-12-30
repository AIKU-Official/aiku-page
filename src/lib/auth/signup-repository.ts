import "server-only";

import { Repository } from "@/lib/supabase/repository";
import { unwrap } from "@/lib/supabase/unwrap";

import type { Account } from "./accounts";

/** What a sign-up is checked against, and the requests kept of those that did not match. */
export class SignupRepository extends Repository {
  /** How many checks of this account have failed. */
  async attempts(accountId: string): Promise<number> {
    const request = unwrap(
      await this.db
        .from("member_signup_requests")
        .select("attempts")
        .eq("user_id", accountId)
        .maybeSingle(),
    );
    return request?.attempts ?? 0;
  }

  /** The roster members of this name and generation, with the digest of their student ID. */
  async candidates(
    name: string,
    generation: string,
  ): Promise<{ id: string; digest: string | null }[]> {
    const members = this.rows(
      await this.db
        .from("members")
        .select("id, generations!inner(name), member_student_ids(digest)")
        .eq("name", name)
        .eq("generations.name", generation),
    );
    return members.map((member) => ({
      id: member.id,
      digest: member.member_student_ids?.digest ?? null,
    }));
  }

  /** The key of a generation by its name; null for one AIKU does not have. */
  async generationId(name: string): Promise<string | null> {
    const generation = unwrap(
      await this.db.from("generations").select("id").eq("name", name).maybeSingle(),
    );
    return generation?.id ?? null;
  }

  /** How many other accounts have failed for the person of this name and generation. */
  async failedElsewhere(
    accountId: string,
    name: string,
    generationId: string | null,
  ): Promise<number> {
    return this.rows(
      await this.db
        .from("member_signup_requests")
        .select("user_id")
        .eq("name", name)
        .filter("generation_id", generationId ? "eq" : "is", generationId)
        .neq("user_id", accountId),
    ).length;
  }

  /** Keeps what an account claimed, for an admin to review. */
  async keep(
    account: Account,
    claimed: { name: string; generationId: string | null },
    attempts: number,
  ): Promise<void> {
    unwrap(
      await this.db.from("member_signup_requests").upsert({
        user_id: account.id,
        email: account.email,
        name: claimed.name,
        generation_id: claimed.generationId,
        attempts,
      }),
    );
  }
}
