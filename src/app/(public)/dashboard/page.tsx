import type { Metadata } from "next";

import { StudioHero } from "@/components/studio/StudioHero";
import { StudioHome } from "@/components/studio/StudioHome";
import { Section } from "@/components/ui/Section";

export const metadata: Metadata = {
  title: { absolute: "AIKU Dashboard" },
  description: "AIKU 학회원을 위한 활동 공간입니다.",
  robots: { index: false, follow: false },
};

// The page itself is the same for everyone; what a member sees is loaded in
// the browser with their session, and only members with 일반 or above get it.
export default function StudioPage() {
  return (
    <>
      <StudioHero />
      <Section>
        <div className="site-container">
          <StudioHome />
        </div>
      </Section>
    </>
  );
}
