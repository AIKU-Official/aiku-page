import type { Metadata } from "next";

import { Recruiting } from "@/components/recruitment/Recruiting";

export const metadata: Metadata = {
  title: "리크루팅",
  description: "AIKU 리크루팅 일정과 접근 권한을 관리하는 페이지입니다.",
};

/** For whoever works on the recruiting. The page itself holds nothing; its data is read with their session. */
export default function RecruitingPage() {
  return (
    <div className="site-container pt-12 pb-24 max-sm:pt-8 max-sm:pb-14">
      <Recruiting />
    </div>
  );
}
