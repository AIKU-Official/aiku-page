"use client";

import { getProfileForViewer } from "@/actions/profile";
import { ErrorNotice } from "@/components/ui/ErrorNotice";
import { Loading } from "@/components/ui/Loading";
import { useMemberAccount } from "@/lib/auth/member";
import { useSignedInData } from "@/lib/auth/signed-in-data";

import { ProfileContent } from "./ProfileContent";

/**
 * The page of a member whose profile is not public. Visitors are told so; an
 * admin (a current officer) sees the profile, loaded in the browser through
 * the admin session, so the page's static HTML never contains it.
 */
export function PrivateProfile({ memberId }: { memberId: string }) {
  const account = useMemberAccount();
  const [state] = useSignedInData(account?.admin ? memberId : null, () =>
    getProfileForViewer(memberId),
  );

  if (account?.admin && state.status === "ready") {
    return (
      <>
        <p className="mb-6 rounded-control bg-surface-soft px-4 py-3 text-small text-muted">
          비공개 프로필입니다. 본인과 운영자에게만 보입니다.
        </p>
        <ProfileContent {...state.data} as="h1" />
      </>
    );
  }
  if (account?.admin && state.status === "loading") {
    return <Loading className="py-16 text-center">프로필을 불러오는 중입니다…</Loading>;
  }
  if (account?.admin && state.status === "error") {
    return <ErrorNotice>{state.message}</ErrorNotice>;
  }
  return <p className="py-16 text-center text-muted">공개된 프로필이 없습니다.</p>;
}
