import { PageHero } from "@/components/layout/PageHero";
import { ManageTabs } from "@/components/manage/ManageTabs";

/** 운영자: what each generation's officers run the society with. Every page checks for an admin itself. */
export default function ManageLayout({ children }: LayoutProps<"/manage">) {
  return (
    <>
      <PageHero
        eyebrow="Manage"
        title="AIKU 운영 관리"
        lead="출석과 활동 점수, 회원, 권한, 기수 전환, 시즌을 한곳에서 조회하고 관리합니다."
      />
      <div className="site-container pt-8 max-sm:pt-5">
        <ManageTabs />
        <div className="pt-10 max-sm:pt-7">{children}</div>
      </div>
    </>
  );
}
