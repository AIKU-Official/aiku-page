import type { Metadata } from "next";

import { PageHero } from "@/components/layout/PageHero";
import { Section } from "@/components/layout/Section";
import { NewsArchive } from "@/components/news/NewsArchive";
import { getNews } from "@/lib/data/public";
import { NEWS_PAGE_KINDS } from "@/lib/news/kinds";

export const metadata: Metadata = {
  title: "News",
  description: "AIKU 학회원들의 수상 실적과 학회 소식을 모았습니다.",
  alternates: { canonical: "/news" },
};

export const revalidate = 3600;

export default async function NewsPage() {
  return (
    <>
      <PageHero
        eyebrow="News"
        title="AIKU News"
        lead="AIKU 학회원들이 대회에서 거둔 수상 실적과 학회 소식을 모았습니다."
      />
      <Section>
        <div className="site-container">
          <NewsArchive
            items={await getNews({ kinds: NEWS_PAGE_KINDS.news })}
            by="kind"
            empty="등록된 소식이 아직 없습니다."
          />
        </div>
      </Section>
    </>
  );
}
