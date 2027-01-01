"use client";

import { useEffect } from "react";

import { PageHero } from "@/components/layout/PageHero";
import { Button } from "@/components/ui/Button";
import { Section } from "@/components/ui/Section";

/** A page that failed while it was drawn: said in the site's own words, with a way to try again. */
export default function PageError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useEffect(() => console.error(error), [error]);
  return (
    <>
      <PageHero
        eyebrow="ERROR"
        title="페이지를 표시하지 못했습니다."
        lead="일시적인 오류일 수 있습니다. 잠시 후 다시 시도해 주세요."
      />
      <Section>
        <div className="site-container">
          <Button onClick={retry}>다시 시도</Button>
        </div>
      </Section>
    </>
  );
}
