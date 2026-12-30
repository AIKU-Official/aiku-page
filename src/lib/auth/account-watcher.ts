"use client";

import {
  accountOf,
  type AccountStanding,
  type MemberAccount,
  withStanding,
} from "./member-account";

/** The signed-in account, `null` when signed out and `undefined` while unknown. */
export type AccountState = MemberAccount | null | undefined;

/**
 * Follows who is signed in, once for the whole tab, so that every component sees a sign-in
 * or sign-out at once. Whose the account is, it asks `readStanding`.
 */
export class AccountWatcher {
  private state: AccountState;
  private started = false;
  /** The newest reading of the account; an older one that ends later is dropped. */
  private latest = 0;
  private readonly listeners = new Set<() => void>();

  constructor(private readonly readStanding: () => Promise<AccountStanding>) {}

  readonly current = (): AccountState => this.state;

  /** Calls `listener` at every change; answers how to stop. */
  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /** Starts following the member session. Downloads the Supabase client, so call it only when needed. */
  start(): void {
    if (this.started) return;
    this.started = true;
    this.publish(undefined);
    void import("@/lib/supabase/auth-client").then(({ getAuthClient }) => {
      getAuthClient().auth.onAuthStateChange((_event, session) => {
        if (!session) {
          this.latest++;
          // Signed out: the admin session and the file pass go with the member session.
          if (this.state?.member)
            void import("@/actions/auth").then(({ clearSessions }) => clearSessions());
          this.publish(null);
          return;
        }
        const base = accountOf(session.user);
        // Supabase forbids awaiting its own calls inside this callback, so the
        // membership lookup runs right after it returns.
        setTimeout(() => void this.read(base, session.access_token), 0);
      });
    });
  }

  /** Nobody is signed in, unless the session is already followed and says otherwise. */
  assumeSignedOut(): void {
    if (!this.started) this.publish(null);
  }

  /** Re-reads the member and their rights after either changed, e.g. right after sign-up links the account. */
  async refresh(): Promise<void> {
    if (this.state) await this.readAgain(this.state);
  }

  /**
   * Reads who the account belongs to, then their rights. Until those are there the same
   * member keeps the ones they had, so a page open in the tab does not lose them meanwhile;
   * nor does it when they cannot be read (a phone waking without its network), which is
   * tried again after `wait`.
   */
  private async read(base: MemberAccount, accessToken: string, wait = 1000): Promise<void> {
    const turn = ++this.latest;
    try {
      await this.readTurn(turn, base, accessToken);
    } catch {
      setTimeout(() => {
        if (turn === this.latest) void this.readAgain(base, Math.min(wait * 2, 30_000));
      }, wait);
    }
  }

  /** With the token as it is by now: it may have been renewed since. */
  private async readAgain(base: MemberAccount, wait?: number): Promise<void> {
    const { getAuthClient } = await import("@/lib/supabase/auth-client");
    const { data } = await getAuthClient().auth.getSession();
    if (data.session) await this.read(base, data.session.access_token, wait);
  }

  private async readTurn(turn: number, base: MemberAccount, accessToken: string): Promise<void> {
    const standing = await this.readStanding();
    if (turn !== this.latest) return;
    const known = this.state;
    const { admin, root, recruiting, rightsAt } =
      known?.member && known.member.id === standing.member?.id ? known : base;
    this.publish({ ...withStanding(base, standing), admin, root, recruiting, rightsAt });
    if (!standing.member) return;
    // The server renews the member's file pass and, for admins (isAdminLevel),
    // sets or clears the admin session; the account learns whether it is one.
    const { syncAdminSession } = await import("@/actions/auth");
    const rights = await syncAdminSession(accessToken);
    if (turn === this.latest && this.state)
      this.publish({ ...this.state, ...rights, rightsAt: Date.now() });
  }

  private publish(next: AccountState): void {
    this.state = next;
    this.listeners.forEach((listener) => listener());
  }
}
