import "server-only";

import { Repository } from "@/lib/supabase/repository";
import { unwrap } from "@/lib/supabase/unwrap";

import type { Account } from "./accounts";

/** Whom a sign-up says it is: a name and a generation, null for one AIKU does not have. */
export type Claim = { name: string; generationId: string | null };
/** The claim kept of an account that is not linked yet, and how often it was checked. */
export type SignupRequest = Claim & { attempts: number };

/** What a sign-up is checked against, and the requests kept of those that did not match. */
export class SignupRepository extends Repository {
  /** The request kept of an account; null when it has made none. */
  async of(accountId: string): Promise<SignupRequest | null> {
    const request = unwrap(
      await this.db
        .from("member_signup_requests")
        .select("name, generation_id, attempts")
        .eq("user_id", accountId)
        .maybeSingle(),
    );
    return (
      request && {
        name: request.name,
        generationId: request.generation_id,
        attempts: request.attempts,
      }
    );
  }

  /** The roster members of a claim, with the digest of their student ID. */
  async candidates({
    name,
    generationId,
  }: Claim): Promise<{ id: string; digest: string | null }[]> {
    if (!generationId) return [];
    const members = this.rows(
      await this.db
        .from("members")
        .select("id, member_student_ids(digest)")
        .eq("name", name)
        .eq("generation_id", generationId),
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

  /** How many other accounts have a request open for the person of this claim. */
  async claimedElsewhere(accountId: string, { name, generationId }: Claim): Promise<number> {
    return this.rows(
      await this.db
        .from("member_signup_requests")
        .select("user_id")
        .eq("name", name)
        .filter("generation_id", generationId ? "eq" : "is", generationId)
        .neq("user_id", accountId),
    ).length;
  }

  /** How many other accounts have a request open that they first made since then. */
  async openedSince(accountId: string, since: Date): Promise<number> {
    return this.rows(
      await this.db
        .from("member_signup_requests")
        .select("user_id")
        .gte("created_at", since.toISOString())
        .neq("user_id", accountId),
    ).length;
  }

  /**
   * Counts one more check of an account and keeps its claim, for an admin to review.
   * False when another check of the account was counted meanwhile: `attempts` is what the
   * caller has read, so of several checks at once only one goes on.
   */
  async count(account: Account, { name, generationId }: Claim, attempts: number): Promise<boolean> {
    const claimed = { email: account.email, name, generation_id: generationId };
    if (attempts === 0) {
      const { error } = await this.db
        .from("member_signup_requests")
        .insert({ user_id: account.id, ...claimed, attempts: 1 });
      if (error?.code === "23505") return false;
      unwrap({ data: null, error });
      return true;
    }
    const counted = this.rows(
      await this.db
        .from("member_signup_requests")
        .update({ ...claimed, attempts: attempts + 1 })
        .eq("user_id", account.id)
        .eq("attempts", attempts)
        .select("user_id"),
    );
    return counted.length > 0;
  }
}
