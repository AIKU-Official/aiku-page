import type { Metadata } from "next";

import { PageHero } from "@/components/layout/PageHero";
import { Recruiting } from "@/components/recruitment/Recruiting";

export const metadata: Metadata = {
  title: "리크루팅",
  description: "AIKU 리크루팅 일정을 관리하는 페이지입니다.",
};

/** For whoever works on the recruiting. The page itself holds nothing; its data is read with their session. */
export default function RecruitingPage() {
  return (
    <>
      <PageHero
        eyebrow="Recruiting"
        title="AIKU 리크루팅"
        lead="기수별 리크루팅 일정을 조회하고 관리합니다. 변경 내용은 사이트에 즉시 반영됩니다."
      />
      <div className="site-container pt-12 pb-24 max-sm:pt-8 max-sm:pb-14">
        <Recruiting />
      </div>
    </>
  );
}
