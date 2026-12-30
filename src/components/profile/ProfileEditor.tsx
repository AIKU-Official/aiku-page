"use client";

import { getMyProfile } from "@/actions/profile";
import { MemberGate } from "@/components/auth/MemberGate";
import { RegisterNotice } from "@/components/auth/RegisterNotice";

import { ProfileForm } from "./ProfileForm";

const MEMBERS_ONLY = "학회원으로 확인된 계정만 프로필을 수정할 수 있습니다.";

/** Edit form for the signed-in member's own profile. */
export function ProfileEditor() {
  return (
    <MemberGate
      load={getMyProfile}
      checking="프로필을 불러오는 중입니다…"
      loading="프로필을 불러오는 중입니다…"
      signedOut={MEMBERS_ONLY}
      refused={({ pending }) => <RegisterNotice pending={pending}>{MEMBERS_ONLY}</RegisterNotice>}
    >
      {(page) => <ProfileForm page={page} />}
    </MemberGate>
  );
}
