"use client";

import { getMyProfile } from "@/actions/profile";
import type { MemberAccount } from "@/lib/auth/member";
import { useSignedInData } from "@/lib/auth/signed-in-data";

/** Loads the signed-in member's own profile once their roster link is known. */
export function useMyProfile(account: MemberAccount | null | undefined) {
  return useSignedInData(account?.member?.id, getMyProfile);
}
