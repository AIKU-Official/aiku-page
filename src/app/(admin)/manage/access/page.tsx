import type { Metadata } from "next";

import { AccessPyramid } from "@/components/manage/AccessPyramid";
import { requireAdmin } from "@/lib/auth/session";
import { ManageOperations } from "@/lib/manage/operations";

export const metadata: Metadata = {
  title: "권한 관리",
  description: "AIKU 사이트의 권한을 조회하고 배정하는 페이지입니다.",
};

/** Who holds which rights on the site, and giving them. */
export default async function ManageAccessPage() {
  const { memberId } = await requireAdmin("/manage/access");
  return (
    <div className="pb-24 max-sm:pb-14">
      <AccessPyramid members={await new ManageOperations(memberId).access()} />
    </div>
  );
}
