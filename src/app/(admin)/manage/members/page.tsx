import type { Metadata } from "next";

import { RosterBoard } from "@/components/manage/RosterBoard";
import { requireAdmin } from "@/lib/auth/session";
import { accessApart } from "@/lib/members/access";
import { loadAccess, loadOfficers, loadRoster, loadSignups } from "@/lib/manage/load";

export const metadata: Metadata = {
  title: "회원 관리",
  description: "AIKU 명단과 가입 요청을 관리하는 페이지입니다.",
};

/** The roster as the officers keep it, and the sign-ups that wait for them. */
export default async function ManageMembersPage() {
  const { memberId } = await requireAdmin("/manage/members");
  const [roster, officers, signups, access] = await Promise.all([
    loadRoster(),
    loadOfficers(memberId),
    loadSignups(memberId),
    loadAccess(memberId),
  ]);
  return (
    <div className="pb-24 max-sm:pb-14">
      <RosterBoard
        {...roster}
        officers={officers}
        signups={signups}
        access={Object.fromEntries(
          access.flatMap((member) => {
            const apart = accessApart(member);
            return apart ? [[member.id, apart]] : [];
          }),
        )}
      />
    </div>
  );
}
