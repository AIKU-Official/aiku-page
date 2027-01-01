"use client";

import { useEffect, useSyncExternalStore } from "react";

import { isAccessLevel, isInsider } from "@/lib/access/rights";
import { formatPositions, POSITION_SELECT } from "@/lib/members/positions";
import type { MemberGrade } from "@/lib/members/types";
import { hasStoredMemberSession } from "@/lib/supabase/auth-client";

import { type AccountState, AccountWatcher } from "./account-watcher";
import type { AccountStanding } from "./member-account";

/**
 * Reads the signed-in user's own link and request rows (Row Level Security allows only
 * those). Throws when they cannot be read: that is not an account that is no member's.
 */
export async function loadMembership(): Promise<AccountStanding> {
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
  const failed = link.error ?? request.error ?? level.error;
  if (failed) throw failed;
  const member = link.data?.members;
  return {
    member: member
      ? {
          id: member.id,
          name: member.name,
          generation: member.generations.name,
          department: member.department ?? "",
          grade: member.grade as MemberGrade,
          position: formatPositions(member.public_positions),
          avatarPath: member.member_profiles?.avatar_path ?? null,
          insider: isAccessLevel(level.data) && isInsider(level.data),
        }
      : null,
    pending: Boolean(request.data),
  };
}

/**
 * Where someone who has just signed in goes: to `next`, or first to sign-up with an account
 * that is no member's yet. When that cannot be told, `next` itself says what is missing.
 */
export async function afterSignIn(next: string): Promise<string> {
  try {
    return (await loadMembership()).member ? next : "/login/register";
  } catch {
    return next;
  }
}

/** The one watcher of the tab. */
const account = new AccountWatcher(loadMembership);

/** Starts following the member session. Downloads the Supabase client, so call it only when needed. */
export const watchMemberAccount = () => account.start();

/** Re-reads the member and their rights after either changed, e.g. right after sign-up links the account. */
export const refreshMemberAccount = () => account.refresh();

/**
 * The signed-in account, `null` when signed out and `undefined` while unknown.
 * With `eager: false` the Supabase client is only downloaded for visitors who
 * already have a stored session, so signed-out visitors pay nothing for it.
 */
export function useMemberAccount({ eager = false } = {}): AccountState {
  const state = useSyncExternalStore(account.subscribe, account.current, () => undefined);

  useEffect(() => {
    if (eager || hasStoredMemberSession()) account.start();
    else account.assumeSignedOut();
  }, [eager]);

  return state;
}
