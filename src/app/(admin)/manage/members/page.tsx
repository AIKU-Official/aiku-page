import type { Metadata } from "next";

import { RosterBoard } from "@/components/manage/RosterBoard";
import { accessApart } from "@/lib/access/rights";
import { requireAdmin } from "@/lib/auth/session";
import { ManageOperations } from "@/lib/manage/operations";
import { MemberRepository } from "@/lib/members/repository";

export const metadata: Metadata = {
  title: "회원 관리",
  description: "AIKU 명단과 가입 요청을 관리하는 페이지입니다.",
};

/** The roster as the officers keep it, and the sign-ups that wait for them. */
export default async function ManageMembersPage() {
  const { memberId } = await requireAdmin("/manage/members");
  const operations = new ManageOperations(memberId);
  const [roster, officers, signups, access] = await Promise.all([
    new MemberRepository().roster(),
    operations.officers(),
    operations.signups(),
    operations.access(),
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
