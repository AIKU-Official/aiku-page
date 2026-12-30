"use client";

import { RegisterNotice } from "@/components/auth/RegisterNotice";
import { ProfileContent } from "@/components/profile/ProfileContent";
import { useMyProfile } from "@/components/profile/useMyProfile";
import { ButtonLink } from "@/components/ui/Button";
import { ErrorNotice } from "@/components/ui/ErrorNotice";
import { Loading } from "@/components/ui/Loading";
import { Notice } from "@/components/ui/Notice";
import { Pill } from "@/components/ui/Pill";
import { useMemberAccount } from "@/lib/auth/member";
import { loginHref } from "@/lib/auth/return-to";

/** The signed-in member's own profile, with the way in to editing it. */
export function ProfileView() {
  const account = useMemberAccount({ eager: true });
  const [state] = useMyProfile(account);

  if (account === undefined) {
    return <Loading>계정을 확인 중입니다…</Loading>;
  }
  if (account === null) {
    return (
      <Notice action={{ href: loginHref("/profile"), label: "로그인" }}>
        프로필은 로그인한 뒤에 볼 수 있습니다.
      </Notice>
    );
  }
  if (!account.member) {
    return (
      <RegisterNotice pending={account.pending}>
        학회원으로 확인되면 프로필을 만들 수 있습니다.
      </RegisterNotice>
    );
  }
  if (state.status === "loading") {
    return <Loading>프로필을 불러오는 중입니다…</Loading>;
  }
  if (state.status === "error") {
    return <ErrorNotice>{state.message}</ErrorNotice>;
  }

  const { profile } = state.data;
  return (
    <div className="grid gap-10 max-sm:gap-8">
      <ProfileContent {...state.data} />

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
