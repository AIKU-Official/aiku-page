import type { Metadata } from "next";

import { AikuthonNoticeCard } from "@/components/aikuthon/AikuthonNoticeCard";
import { StudioHero } from "@/components/studio/StudioHero";
import { StudioHome } from "@/components/studio/StudioHome";
import { Section } from "@/components/ui/Section";
import { AikuthonRepository } from "@/lib/aikuthons/repository";

export const metadata: Metadata = {
  title: { absolute: "AIKU Dashboard" },
  description: "AIKU 학회원을 위한 활동 공간입니다.",
  robots: { index: false, follow: false },
};

// Refreshed on demand when an AIKUTHON changes; hourly as a safety net.
export const revalidate = 3600;

// The page itself is the same for everyone; what a member sees is loaded in
// the browser with their session, and only members with 일반 or above get it.
// A coming AIKUTHON, which is public, is announced above it, as on the home
// page that signed-in members are sent here from.
export default async function StudioPage() {
  const aikuthon = await new AikuthonRepository().notice();
  return (
    <>
      <StudioHero />
      <Section>
        <div className="site-container grid gap-12 max-sm:gap-9">
          <AikuthonNoticeCard notice={aikuthon} />
          <StudioHome />
        </div>
      </Section>
    </>
  );
}
