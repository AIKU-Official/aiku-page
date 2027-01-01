import type { Metadata } from "next";

import { PageHero } from "@/components/layout/PageHero";
import { ButtonLink } from "@/components/ui/Button";
import { Section } from "@/components/ui/Section";

export const metadata: Metadata = { title: "페이지를 찾을 수 없습니다" };

/** Any address the site does not have, in the site's own words. */
export default function NotFound() {
  return (
    <>
      <PageHero
        eyebrow="404"
        title="페이지를 찾을 수 없습니다."
        lead="주소가 올바르지 않거나, 변경 또는 삭제된 페이지입니다."
      />
      <Section>
        <div className="site-container">
          <ButtonLink href="/">홈으로 이동</ButtonLink>
        </div>
      </Section>
    </>
  );
}
