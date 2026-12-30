import type { User } from "@supabase/supabase-js";

import type { MemberGrade } from "@/lib/members/types";
import { storageFileUrl } from "@/lib/storage/file-url";

import { emailToLoginId } from "./login-id";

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

/** Whose an account is, as the database says. */
export type AccountStanding = Pick<MemberAccount, "member" | "pending">;

/** What the sign-in itself tells of an account, before the database is asked whose it is. */
export function accountOf(user: User): MemberAccount {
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
}

/** The account once it is known whose it is: a member goes by their roster name and own picture. */
export const withStanding = (account: MemberAccount, standing: AccountStanding): MemberAccount => ({
  ...account,
  ...standing,
  name: standing.member?.name ?? account.name,
  avatarUrl: standing.member?.avatarPath ? storageFileUrl(standing.member.avatarPath) : null,
});
