import type { Metadata } from "next";

import { PageHero } from "@/components/layout/PageHero";
import { Section } from "@/components/layout/Section";
import { NewsArchive } from "@/components/news/NewsArchive";
import { getNews } from "@/lib/data/public";
import { NEWS_PAGE_KINDS } from "@/lib/news/kinds";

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
        lead="AIKU 학회원들이 학회와 학술지에 발표한 논문을 모았습니다. 이름 옆 숫자는 몇 저자인지를 나타내며, 1*은 공동 1저자입니다."
      />
      <Section>
        <div className="site-container">
          <NewsArchive
            items={await getNews({ kinds: NEWS_PAGE_KINDS.publications })}
            showKind={false}
            empty="등록된 논문이 아직 없습니다."
          />
        </div>
      </Section>
    </>
  );
}
