import type { Metadata } from "next";

import { PageHero } from "@/components/layout/PageHero";
import { ProjectArchive } from "@/components/projects/ProjectArchive";

// For members: not for search engines, which can only learn so while they may
// read the page (robots.ts leaves it open to them).
export const metadata: Metadata = {
  title: "프로젝트",
  robots: { index: false, follow: false },
};

/** The projects load in the browser with the member's session. */
export default function ProjectsPage() {
  return (
    <>
      <PageHero
        eyebrow="Projects"
        title="시즌별 프로젝트"
        lead="AIKU 학회원들이 한 시즌 동안 탐구하고 구현한 딥러닝 프로젝트를 시즌별로 소개합니다."
      />
      <ProjectArchive />
    </>
  );
}
