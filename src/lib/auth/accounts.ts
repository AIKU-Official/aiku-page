import "server-only";

import type { User } from "@supabase/supabase-js";

import { createPublicClient } from "@/lib/supabase/public-client";
import { Repository } from "@/lib/supabase/repository";
import { unwrap } from "@/lib/supabase/unwrap";

import { loginIdToEmail } from "./login-id";

/** An account someone signs in with, linked to a roster member or not yet. */
export type Account = { id: string; email: string | null };

const toAccount = (user: User): Account => ({ id: user.id, email: user.email ?? null });

/** The accounts people sign in with, and the roster members they belong to. */
export class AccountRepository extends Repository {
  /** The account behind an access token, which Supabase Auth checks, so it cannot be forged. */
  async ofToken(accessToken: string): Promise<Account | null> {
    const { data } = await this.db.auth.getUser(accessToken);
    return data.user && toAccount(data.user);
  }

  /** The member an access token's account is linked to. */
  async memberOf(accessToken: string): Promise<string | null> {
    const account = await this.ofToken(accessToken);
    return account && this.memberOfAccount(account.id);
  }

  /** The member an account is linked to, or null while it is linked to none. */
  async memberOfAccount(accountId: string): Promise<string | null> {
    const link = unwrap(
      await this.db
        .from("member_accounts")
        .select("member_id")
        .eq("user_id", accountId)
        .maybeSingle(),
    );
    return link?.member_id ?? null;
  }

  /** A roster member's name and grade. */
  async rosterEntry(id: string): Promise<{ id: string; name: string; grade: string } | null> {
    return unwrap(
      await this.db.from("members").select("id, name, grade").eq("id", id).maybeSingle(),
    );
  }

  /** Makes an account for an AIKU ID; null when the ID is taken. */
  async create(loginId: string, password: string, fullName: string): Promise<Account | null> {
    const { data, error } = await this.db.auth.admin.createUser({
      email: loginIdToEmail(loginId),
      password,
      // The address is synthetic, so there is no mailbox to confirm.
      email_confirm: true,
      user_metadata: { login_id: loginId, full_name: fullName },
    });
    if (data.user) return toAccount(data.user);
    if (error?.code === "email_exists" || error?.status === 422) return null;
    throw error ?? new Error("createUser returned no user");
  }

  /** The account of an AIKU ID, for whoever has its password. */
  async withPassword(loginId: string, password: string): Promise<Account | null> {
    // On a client of its own, since a client speaks for whoever signed in on it.
    const { data } = await createPublicClient().auth.signInWithPassword({
      email: loginIdToEmail(loginId),
      password,
    });
    return data.user && toAccount(data.user);
  }

  /** Links an account to its member, which settles the sign-up request it had made. */
  async link(accountId: string, memberId: string): Promise<void> {
    unwrap(
      await this.db.from("member_accounts").insert({ user_id: accountId, member_id: memberId }),
    );
    unwrap(await this.db.from("member_signup_requests").delete().eq("user_id", accountId));
  }

  /** The sign-in methods ("google", "github", "email") that lead to a member. */
  async signInMethods(memberId: string): Promise<string[]> {
    const accounts = this.rows(
      await this.db.from("member_accounts").select("user_id").eq("member_id", memberId),
    );
    const users = await Promise.all(
      accounts.map((account) => this.db.auth.admin.getUserById(account.user_id)),
    );
    return [
      ...new Set(
        users.flatMap(({ data }) => (data.user?.app_metadata.providers ?? []) as string[]),
      ),
    ];
  }
}
