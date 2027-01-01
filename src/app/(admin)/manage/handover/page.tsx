import type { Metadata } from "next";

import { HandoverBoard } from "@/components/manage/HandoverBoard";
import { requireAdmin } from "@/lib/auth/session";
import { ManageOperations } from "@/lib/manage/operations";

export const metadata: Metadata = {
  title: "이임",
  description: "AIKU 차기 기수의 담당자를 지정하는 페이지입니다.",
};

/** Whom each position passes to in the next generation. */
export default async function ManageHandoverPage() {
  const { memberId } = await requireAdmin("/manage/handover");
  return (
    <div className="pb-24 max-sm:pb-14">
      <HandoverBoard {...await new ManageOperations(memberId).handover()} me={memberId} />
    </div>
  );
}
