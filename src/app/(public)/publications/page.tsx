import type { Metadata } from "next";

import { PageHero } from "@/components/layout/PageHero";
import { NewsArchive } from "@/components/news/NewsArchive";
import { Section } from "@/components/ui/Section";
import { NEWS_PAGE_KINDS } from "@/lib/news/kinds";
import { NewsRepository } from "@/lib/news/repository";

export const metadata: Metadata = {
  title: "Publications",
  description: "AIKU 학회원들이 발표한 논문을 모았습니다.",
  alternates: { canonical: "/publications" },
};

export const revalidate = 3600;

export default async function PublicationsPage() {
  return (
    <>
      <PageHero
        eyebrow="Publications"
        title="AIKU Publications"
        lead="AIKU 학회원들이 학회와 학술지에 발표한 논문을 모았습니다."
      />
      <Section>
        <div className="site-container">
          <NewsArchive
            items={await new NewsRepository().list(NEWS_PAGE_KINDS.publications)}
            by="venue"
            empty="등록된 논문이 없습니다."
          />
        </div>
      </Section>
    </>
  );
}
