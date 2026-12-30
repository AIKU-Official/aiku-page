"use client";

import type { User } from "@supabase/supabase-js";
import { useEffect, useSyncExternalStore } from "react";

import { emailToLoginId } from "@/lib/auth/login-id";
import { formatPositions, POSITION_SELECT } from "@/lib/members/positions";
import { isAccessLevel, isInsider } from "@/lib/members/access";
import { storageFileUrl } from "@/lib/storage/file-url";
import type { MemberGrade } from "@/lib/types";
import { hasStoredMemberSession } from "@/lib/supabase/auth-client";

export type MemberAccount = {
  /** Roster name once linked, else the name from Google / GitHub. */
  name: string;
  email: string | null;
  /** AIKU ID for ID / password accounts, else null. */
  loginId: string | null;
  /** "google", "github", or "email" for an AIKU ID / password account. */
  provider: string | null;
  /**
   * The picture the member uploaded on their profile, if any. Pictures from
   * Google or GitHub are deliberately not used.
   */
  avatarUrl: string | null;
  /** The roster member this account is linked to; null until sign-up is verified. */
  member: {
    id: string;
    name: string;
    generation: string;
    department: string;
    grade: MemberGrade;
    position: string;
    /** Uploaded profile picture (storage object key), if any. */
    avatarPath: string | null;
    /** The members' side is open to them: the Dashboard and projects (isInsider). */
    insider: boolean;
  } | null;
  /** A sign-up request is waiting for an admin. */
  pending: boolean;
  /** An admin (the 루트 or 회장단 right); their admin session is set. */
  admin: boolean;
  /** A root, who may also open the database itself (/admin). */
  root: boolean;
  /** Works on the recruiting (/recruiting). */
  recruiting: boolean;
  /** When the three above were last read (0: not yet); what else depends on rights is asked again when it changes. */
  rightsAt: number;
};

const toAccount = (user: User): MemberAccount => {
  const meta = user.user_metadata as Record<string, unknown>;
  const pick = (key: string) => (typeof meta[key] === "string" ? (meta[key] as string) : "");
  const loginId = emailToLoginId(user.email);
  return {
    name: pick("full_name") || pick("name") || pick("user_name") || loginId || user.email || "회원",
    // The address behind an AIKU ID is synthetic and never shown.
    email: loginId ? null : (user.email ?? null),
    loginId,
    avatarUrl: null,
    provider: typeof user.app_metadata.provider === "string" ? user.app_metadata.provider : null,
    member: null,
    pending: false,
    admin: false,
    root: false,
    recruiting: false,
    rightsAt: 0,
  };
};

/** Reads the signed-in user's own link and request rows (Row Level Security allows only those). */
export async function loadMembership(): Promise<Pick<MemberAccount, "member" | "pending">> {
  const { getAuthClient } = await import("@/lib/supabase/auth-client");
  const db = getAuthClient();
  const [link, request, level] = await Promise.all([
    db
      .from("member_accounts")
      .select(
        `members(id, name, department, grade, generations(name), member_profiles(avatar_path), ${POSITION_SELECT})`,
      )
      .maybeSingle(),
    db.from("member_signup_requests").select("user_id").maybeSingle(),
    db.rpc("own_access_level"),
  ]);
  const member = link.data?.members;
  return {
    member: member
      ? {
          id: member.id,
          name: member.name,
          generation: member.generations.name,
          department: member.department ?? "",
          grade: member.grade as MemberGrade,
          position: formatPositions(member.shown_positions),
          avatarPath: member.member_profiles?.avatar_path ?? null,
          insider: isAccessLevel(level.data) && isInsider(level.data),
        }
      : null,
    pending: Boolean(request.data),
  };
}

const withMembership = (
  account: MemberAccount,
  membership: Pick<MemberAccount, "member" | "pending">,
): MemberAccount => ({
  ...account,
  ...membership,
  name: membership.member?.name ?? account.name,
  avatarUrl: membership.member?.avatarPath ? storageFileUrl(membership.member.avatarPath) : null,
});

type AccountState = MemberAccount | null | undefined;

// One shared watcher, so every component sees a sign-in or sign-out at once.
let state: AccountState;
let started = false;
// The newest reading of the account; an older one that ends later is dropped.
let latest = 0;
const listeners = new Set<() => void>();

const publish = (next: AccountState) => {
  state = next;
  listeners.forEach((listener) => listener());
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/**
 * Reads who the account belongs to, then their rights. Until those are there the same
 * member keeps the ones they had, so a page open in the tab does not lose them meanwhile.
 */
async function readAccount(base: MemberAccount, accessToken: string) {
  const turn = ++latest;
  const membership = await loadMembership();
  if (turn !== latest) return;
  const same = state?.member && state.member.id === membership.member?.id ? state : base;
  const { admin, root, recruiting, rightsAt } = same;
  publish({ ...withMembership(base, membership), admin, root, recruiting, rightsAt });
  if (!membership.member) return;
  // The server renews the member's file pass and, for admins (isAdminLevel),
  // sets or clears the admin session; the account learns whether it is one.
  const { syncAdminSession } = await import("@/actions/auth");
  const rights = await syncAdminSession(accessToken);
  if (turn === latest && state) publish({ ...state, ...rights, rightsAt: Date.now() });
}

/** Starts following the member session. Downloads the Supabase client, so call it only when needed. */
export function watchMemberAccount() {
  if (started) return;
  started = true;
  publish(undefined);
  void import("@/lib/supabase/auth-client").then(({ getAuthClient }) => {
    getAuthClient().auth.onAuthStateChange((_event, session) => {
      if (!session) {
        latest++;
        // Signed out: the admin session and the file pass go with the member session.
        if (state?.member)
          void import("@/actions/auth").then(({ clearSessions }) => clearSessions());
        publish(null);
        return;
      }
      const base = toAccount(session.user);
      // Supabase forbids awaiting its own calls inside this callback, so the
      // membership lookup runs right after it returns.
      setTimeout(() => void readAccount(base, session.access_token), 0);
    });
  });
}

/** Re-reads the member and their rights after either changed, e.g. right after sign-up links the account. */
export async function refreshMemberAccount() {
  if (!state) return;
  const { getAuthClient } = await import("@/lib/supabase/auth-client");
  const { data } = await getAuthClient().auth.getSession();
  if (state && data.session) await readAccount(state, data.session.access_token);
}

/**
 * The signed-in account, `null` when signed out and `undefined` while unknown.
 * With `eager: false` the Supabase client is only downloaded for visitors who
 * already have a stored session, so signed-out visitors pay nothing for it.
 */
export function useMemberAccount({ eager = false } = {}): AccountState {
  const account = useSyncExternalStore(
    subscribe,
    () => state,
    () => undefined,
  );

  useEffect(() => {
    if (eager || hasStoredMemberSession()) {
      watchMemberAccount();
    } else if (!started) {
      publish(null);
    }
  }, [eager]);

  return account;
}
