import type { Metadata } from "next";

import { ActivityList, ActivityRow } from "@/components/activities/ActivityRow";
import { PageHero } from "@/components/layout/PageHero";
import { Section, SectionHead } from "@/components/ui/Section";
import { MeetingRepository } from "@/lib/studio/meeting-repository";
import { meetingDays, throughYear } from "@/lib/studio/meetings";

export const metadata: Metadata = {
  title: "활동",
  description: "AIKU의 정기활동과 주요 행사를 확인하세요.",
  alternates: { canonical: "/activities" },
};

// Built ahead; when the activities meet is read again hourly, and at once when it changes.
export const revalidate = 3600;

export default async function ActivitiesPage() {
  const meetings = await new MeetingRepository().all();
  const seminarDays = throughYear(meetings.seminar, meetingDays);
  return (
    <>
      <PageHero
        eyebrow="Activities"
        title="AIKU의 학술 활동과 교류 행사"
        lead="AIKU는 DeepIntoDeep, Momentum, Seminar, Project를 중심으로 배우고 구현하며, 대회와 행사에서 그 결과를 나눕니다."
      />

      <Section>
        <div className="site-container">
          <SectionHead eyebrow="Regular Activities" title="정기활동 소개" />

          <ActivityList>
            <ActivityRow
              id="activity-seminar"
              label="Seminar"
              title={`${seminarDays} 진행되는 지식 공유 세션`}
            >
              {seminarDays} 저녁, 주니어와 시니어가 모두 모여 딥러닝 지식을 공유하는 세션입니다.
              시니어가 돌아가며 발표를 맡고, 한 주간의 프로젝트와 활동을 함께 점검합니다.
            </ActivityRow>

            <ActivityRow
              id="activity-momentum"
              label="Momentum"
              title="직급별로 진행하는 논문 리뷰"
            >
              Junior Momentum과 Senior Momentum으로 나뉘어 매주 진행되는 논문 리뷰 세션입니다.
              딥러닝이 어떻게 쓰이는지 폭넓게 다루는 Seminar와 달리, 논문 내용 자체에 집중하는 보다
              학술적인 세션입니다. 주니어와 시니어 모두 돌아가며 발표를 맡습니다.
            </ActivityRow>

            <ActivityRow
              id="activity-deepintodeep"
              label="DeepIntoDeep"
              title="방학 중 주니어를 위한 딥러닝 부트캠프"
            >
              AIKU만의 체계적인 커리큘럼으로 이루어진 주니어 학회원 대상 딥러닝 부트캠프입니다. 방학
              동안 {throughYear(meetings.deepintodeep, meetingDays)}, 열두 번에 걸쳐 딥러닝
              입문자라면 꼭 알아야 할 기본 이론과 개념부터 다양한 응용 방법론까지 밀도 있게
              다룹니다.
            </ActivityRow>

            <ActivityRow
              id="activity-project"
              label="Project"
              title="딥러닝으로 실제 문제를 해결하는 팀 프로젝트"
            >
              Seminar와 Momentum이 학술적인 지식 공유에 집중한다면, Project에서는 딥러닝으로 실제
              문제를 풀어 보는 과정을 직접 경험합니다. 주니어는 학기 동안 기술학술부가 발제한
              프로젝트를, 시니어는 방학과 학기마다 직접 발제하고 투표로 팀을 꾸린 프로젝트를 하나씩
              진행합니다. 결과는 방학 마지막 Seminar와 학기 말 정기 Conference에서 발표합니다.
            </ActivityRow>

            <ActivityRow
              id="activity-conference"
              label="Conference"
              title="한 학기의 활동을 공개하는 가장 큰 행사"
            >
              학기 말에 열리는 정기 Conference는 AIKU의 한 학기를 정리하는 자리로, 그동안의
              정기·비정기 행사를 소개하고 Junior Project와 Senior Project의 결과를 발표합니다. 지도
              교수님들과 전 학회원들의 평가를 종합해 우수 프로젝트를 시상하며, 학회원뿐만 아니라
              외부에도 공개되는 AIKU의 가장 큰 행사입니다.
            </ActivityRow>

            <ActivityRow
              id="activity-study"
              label="Study"
              title="관심 분야를 함께 공부하는 자율 학술 활동"
            >
              배우고 싶은 분야가 같은 학회원들이 자발적으로 모여 계획을 세우고, 그 분야를 함께
              공부하며 내용을 공유하는 자율적인 학술 활동입니다.
            </ActivityRow>
          </ActivityList>
        </div>
      </Section>

      <Section soft>
        <div className="site-container">
          <SectionHead eyebrow="AIKUTHON" title="배운 딥러닝을 겨루는 대회">
            AIKUTHON에는 모든 학회원이, JUNIORTHON에는 모든 주니어가 참가합니다.
          </SectionHead>

          <ActivityList>
            <ActivityRow
              id="activity-juniorthon"
              label="JUNIORTHON"
              title="주니어 학회원을 위한 대회"
            >
              주니어 학회원이 참가하는 대회로, AIKUTHON과 함께 반년마다 한 번씩 열립니다.
              DeepIntoDeep과 Junior Momentum에서 배운 딥러닝을 팀으로 직접 적용해 봅니다.
            </ActivityRow>

            <ActivityRow
              id="activity-aikuthon"
              label="AIKUTHON"
              title="AIKU 자체 제작 무박 2일 데이터톤"
            >
              AIKU 주관으로 반년마다 열리는 자체 제작 무박 2일 데이터톤입니다. DeepIntoDeep,
              Momentum, Seminar, Project에서 배운 딥러닝 지식을 직접 적용해 볼 수 있는 행사로,
              주어진 Theme에 따라 팀을 이루어 결과물을 만들고 발표합니다.
            </ActivityRow>

            <ActivityRow
              id="activity-joint-contest"
              label="협업 대회"
              title="다른 학회와 함께 여는 데이터톤과 해커톤"
            >
              다른 대학의 딥러닝 학회와 함께 여는 연합 대회입니다. YBIGTA, KUBIG, brAIn, HAI 등과
              함께 문제를 만들고, 여러 학회의 학회원이 한자리에서 실력을 겨룹니다.
            </ActivityRow>
          </ActivityList>
        </div>
      </Section>

      <Section>
        <div className="site-container">
          <SectionHead eyebrow="Networking Day" title="함께 어울리는 교류 행사">
            Networking Day는 학회원 사이의 친목을 다지고 학회 밖과 교류하는 행사로, 모든 학회원이
            참석합니다.
          </SectionHead>

          <ActivityList>
            <ActivityRow id="activity-ot" label="OT" title="새 학회원을 맞는 오리엔테이션">
              새 학회원이 들어오면 오리엔테이션으로 활동을 시작합니다. 뒤풀이까지 함께하며 주니어와
              시니어가 처음 인사를 나누는 자리입니다.
            </ActivityRow>

            <ActivityRow id="activity-mt" label="MT" title="1박 2일 동안 함께 지내는 자리">
              학회원이 1박 2일 동안 함께 지내며 가까워지는 자리입니다. 주니어와 시니어가 모두
              참석하고, 활동 OB도 함께할 수 있습니다.
            </ActivityRow>

            <ActivityRow
              id="activity-hyskai"
              label="HYSKAI (구 HAYAKU)"
              title="연세대학교 YAI, 한양대학교 HAI와 함께하는 연합 Conference"
            >
              AIKU는 연세대학교 YAI, 한양대학교 HAI와 교류관계를 맺고 있으며, 연합 Conference를
              개최하여 최신 딥러닝 기술 동향과 분야에 대한 인사이트를 나눕니다. 또한 외부 워크샵 및
              세미나 견학 등의 활동을 통해 학술적 교류를 비롯한 다양한 경험을 쌓을 수 있습니다.
            </ActivityRow>

            <ActivityRow
              id="activity-invited-talk"
              label="연사 초청"
              title="현업 연구원·개발자 초청 강연"
            >
              현업에서 일하는 연구원과 개발자를 초청해 강연을 듣고, 실무와 연구에 대한 질문을 나누는
              자리입니다.
            </ActivityRow>

            <ActivityRow
              id="activity-homecoming-day"
              label="Homecoming Day"
              title="OB 학회원과 함께하는 네트워킹"
            >
              AIKU의 OB 학회원을 초청하여 전 기수의 학회원이 참석하는 친목 행사입니다. 현업에서
              다양한 업무를 하고 계시는 OB 학회원분들의 경험을 공유받고, 네트워킹하는 기회를
              마련합니다.
            </ActivityRow>
          </ActivityList>
        </div>
      </Section>
    </>
  );
}
