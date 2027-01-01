import type { Metadata } from "next";

import { CurriculumSections } from "@/components/curriculum/CurriculumSections";
import { PageHero } from "@/components/layout/PageHero";
import { Eyebrow } from "@/components/ui/Eyebrow";
import { Section } from "@/components/ui/Section";
import { MeetingRepository } from "@/lib/studio/meeting-repository";

export const metadata: Metadata = {
  title: "소개",
  description: "AIKU 소개와 주니어·시니어 커리큘럼을 확인하세요.",
  alternates: { canonical: "/about" },
};

// Built ahead; when the activities meet is read again hourly, and at once when it changes.
export const revalidate = 3600;

export default async function AboutPage() {
  const meetings = await new MeetingRepository().all();
  return (
    <>
      <PageHero
        eyebrow="About AIKU"
        title={
          <>
            지식 공유를 통해 성장으로 함께 나아가는
            <br />
            고려대학교 딥러닝 학회 AIKU
          </>
        }
        lead="AIKU는 딥러닝을 공부하고자 하는 고려대학교 학생들이 모여 교육, 연구, 응용 프로젝트와 토론을 이어가는 고려대학교 정보대학 딥러닝 학회입니다."
      />

      <Section>
        <div className="site-container grid reveal grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] items-start gap-16 max-lg:grid-cols-1 max-lg:gap-6">
          <div>
            <Eyebrow>Our Approach</Eyebrow>
            <h2>AIKU가 지향하는 방식</h2>
          </div>
          <div className="grid gap-5 text-lead text-body">
            <p>
              AIKU는 지식 공유와 학습 네트워크로 학회원의 역량을 키우는 것을 목표로 스터디,
              프로젝트, 외부 대회 참여, 산학협력 등을 진행합니다. 배운 내용은 Momentum과 Seminar에서
              발표하며 나누고, 프로젝트로 직접 구현해 결과로 이어갑니다.
            </p>
            <p>
              2022년 여름학기, 고려대학교 컴퓨터학과 서홍석 교수님의 지도 아래 정보대학 학생들을
              중심으로 설립되었고, 지금은 다양한 배경을 가진 학회원들이 함께하고 있습니다.
              인공지능과 딥러닝에 관심 있는 고려대학교 서울캠퍼스 학부·대학원생이라면 학과와
              관계없이 누구나 지원할 수 있습니다.
            </p>
            <p>무엇보다 꾸준히 배우려는 태도와 함께 성장하려는 문화를 중요하게 생각합니다.</p>
          </div>
        </div>
      </Section>

      <CurriculumSections meetings={meetings} />
    </>
  );
}
