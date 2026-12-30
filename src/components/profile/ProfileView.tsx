"use client";

import { getMyProfile } from "@/actions/profile";
import { MemberGate } from "@/components/auth/MemberGate";
import { RegisterNotice } from "@/components/auth/RegisterNotice";
import { ButtonLink } from "@/components/ui/Button";
import { Pill } from "@/components/ui/Pill";
import type { ProfilePage } from "@/lib/profile/repository";

import { ProfileContent } from "./ProfileContent";

/** The signed-in member's own profile, with the way in to editing it. */
export function ProfileView() {
  return (
    <MemberGate
      load={getMyProfile}
      loading="프로필을 불러오는 중입니다…"
      signedOut="프로필은 로그인한 뒤에 볼 수 있습니다."
      refused={({ pending }) => (
        <RegisterNotice pending={pending}>
          학회원으로 확인되면 프로필을 만들 수 있습니다.
        </RegisterNotice>
      )}
    >
      {(page) => <OwnProfile page={page} />}
    </MemberGate>
  );
}

function OwnProfile({ page }: { page: ProfilePage }) {
  const { profile } = page;
  return (
    <div className="grid grid-cols-1 gap-10 max-sm:gap-8">
      <ProfileContent {...page} />

      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-t border-soft-line pt-5">
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-small text-muted">
          <Pill tone={profile.isPublic ? "bg-green-100 text-green-800" : undefined}>
            {profile.isPublic ? "공개 중" : "비공개"}
          </Pill>
          {profile.isPublic
            ? "Members 페이지에서 누구나 이 프로필을 볼 수 있습니다."
            : "본인과 운영자만 이 프로필을 볼 수 있습니다."}
        </p>
        <ButtonLink href="/profile/edit" variant="secondary" size="sm">
          프로필 수정
        </ButtonLink>
      </div>
    </div>
  );
}
