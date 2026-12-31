import type { Metadata } from "next";

import { AikuthonNoticeCard } from "@/components/aikuthon/AikuthonNoticeCard";
import { HomeHero } from "@/components/home/HomeHero";
import { LinkPanel } from "@/components/home/LinkPanel";
import { SiteNavLink } from "@/components/navigation/SiteNavLink";
import { LatestNews } from "@/components/news/LatestNews";
import { RecruitmentCard } from "@/components/recruitment/RecruitmentCard";
import { StudioRedirect } from "@/components/studio/StudioRedirect";
import { EmptyNotice } from "@/components/ui/EmptyNotice";
import { ArrowRightIcon } from "@/components/ui/icons";
import { Section, SectionHead } from "@/components/ui/Section";
import { AikuthonRepository } from "@/lib/aikuthons/repository";
import { NewsRepository } from "@/lib/news/repository";
import { RecruitmentRepository } from "@/lib/recruitment/repository";
import {
  contactChannels,
  siteDescription,
  siteName,
  siteOgDescription,
  siteOpenGraph,
  siteOrigin,
} from "@/lib/site";

// Refreshed on demand after admin edits; hourly as a safety net.
export const revalidate = 3600;

export const metadata: Metadata = {
  alternates: { canonical: "/" },
  openGraph: { ...siteOpenGraph, description: siteOgDescription },
};

/** Who AIKU is, for search engines: its name, address, logo and channels. */
const organization = {
  "@context": "https://schema.org",
  "@type": "Organization",
  name: siteName,
  alternateName: ["고려대학교 딥러닝 학회 AIKU", "Korea University Deep Learning Society"],
  url: siteOrigin,
  logo: `${siteOrigin}/assets/aiku-symbol-square.png`,
  description: siteDescription,
  parentOrganization: { "@type": "CollegeOrUniversity", name: "고려대학교" },
  sameAs: contactChannels
    .map((channel) => channel.href)
    .filter((href) => href.startsWith("https://")),
};

const homeLinks = [
  {
    href: "/activities",
    label: "Activity",
    title: "강의, 논문 리뷰, 프로젝트",
    description: "직급에 맞춰 배우고 발표하며, 프로젝트로 결과를 만듭니다.",
  },
  {
    href: "/aikuthon",
    label: "AIKUTHON",
    title: "AIKU 자체 데이터톤",
    description: "역대 대회의 문제와 수상팀을 살펴봅니다.",
  },
  {
    href: "/members",
    label: "Members",
    title: "기수별 학회원 네트워크",
    description: "활동 중인 학회원과 AIKU를 거쳐간 학회원의 프로필과 연결 링크를 정리합니다.",
  },
  {
    href: "/contact",
    label: "Contact",
    title: "모집 안내와 공식 채널",
    description: "지원 일정, 문의 채널, AIKU의 소식을 함께 확인할 수 있습니다.",
  },
];

export default async function HomePage() {
  const [news, recruitment, aikuthon] = await Promise.all([
    new NewsRepository().list(),
    new RecruitmentRepository().announced(),
    new AikuthonRepository().notice(),
  ]);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(organization).replace(/</g, "\\u003c") }}
      />
      <StudioRedirect />
      <HomeHero />

      <Section>
        {/* While a recruiting round or an AIKUTHON is announced, its card first,
            across the row. Then four panels, two by two, one below another on phones. */}
        <div className="site-container grid grid-cols-2 gap-5 max-sm:grid-cols-1 max-sm:gap-3">
          <RecruitmentCard
            notice={recruitment}
            announcedOnly
            className="col-span-2 reveal max-sm:col-span-1"
          />
          <AikuthonNoticeCard notice={aikuthon} className="col-span-2 reveal max-sm:col-span-1" />
          {homeLinks.map((link) => (
            <LinkPanel key={link.href} {...link} />
          ))}
        </div>
      </Section>

      <Section soft>
        <div className="site-container">
          {news.length ? (
            <div className="grid reveal gap-5 max-sm:gap-4">
              <LatestNews items={news} />
              <div className="flex flex-wrap gap-x-6 gap-y-2 justify-self-end">
                {[
                  { href: "/news", label: "News" },
                  { href: "/publications", label: "Publications" },
                ].map((page) => (
                  <SiteNavLink
                    key={page.href}
                    href={page.href}
                    className="group inline-flex w-fit items-center gap-1.5 text-small font-semibold text-green-800"
                  >
                    {page.label} 전체 보기
                    <ArrowRightIcon className="size-4 transition-transform group-hover:translate-x-0.5" />
                  </SiteNavLink>
                ))}
              </div>
            </div>
          ) : (
            <>
              <SectionHead eyebrow="News" title="최근 소식" />
              <EmptyNotice>등록된 소식이 없습니다.</EmptyNotice>
            </>
          )}
        </div>
      </Section>
    </>
  );
}
