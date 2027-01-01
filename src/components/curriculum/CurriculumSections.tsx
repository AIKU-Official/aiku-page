import {
  CalendarLane,
  CalendarRow,
  CurriculumCard,
  type Pill,
  TrackCard,
} from "@/components/curriculum/CurriculumParts";
import { TrackDiagram } from "@/components/curriculum/TrackDiagram";
import { Section, SectionHead } from "@/components/ui/Section";
import { type Meetings, meetingTime } from "@/lib/studio/meetings";
import { PROGRAMS } from "@/lib/studio/programs";

const activity = (id: string) => `/activities#activity-${id}`;

const deepIntoDeep = PROGRAMS.deepintodeep.label;
const juniorMomentum = PROGRAMS["junior-momentum"].label;
const seniorMomentum = PROGRAMS["senior-momentum"].label;
const seminar = PROGRAMS.seminar.label;

const juniorPills: Pill[] = [
  { label: deepIntoDeep, href: activity("deepintodeep") },
  { label: juniorMomentum, href: activity("momentum") },
  { label: seminar, href: activity("seminar") },
  { label: "Junior Project", href: activity("project") },
  { label: "JUNIORTHON", href: activity("juniorthon") },
  { label: "AIKUTHON", href: activity("aikuthon") },
];

const seniorPills: Pill[] = [
  { label: seniorMomentum, href: activity("momentum") },
  { label: seminar, href: activity("seminar") },
  { label: "Senior Project", href: activity("project") },
  { label: "AIKUTHON", href: activity("aikuthon") },
];

/**
 * How a year in AIKU is organised: the two ranks and the tracks through them,
 * what each rank does, and the weekly sessions in the break and in term.
 * Activity runs in half-years, a break and the term after it; the copy says
 * 반년 rather than 시즌, which on this site names the four stored seasons.
 */
export function CurriculumSections({ meetings }: { meetings: Meetings }) {
  const { deepintodeep, juniormomentum, momentum, seminar: seminars } = meetings;
  const termTogether =
    juniormomentum?.term && momentum?.term
      ? meetingTime(juniormomentum.term) === meetingTime(momentum.term)
      : false;
  return (
    <>
      <Section id="curriculum" className="scroll-mt-(--header-height)">
        <div className="site-container">
          <SectionHead eyebrow="2-Track System" title="2-Track으로 1년의 활동을 이어갑니다.">
            AIKU는 주니어와 시니어 두 직급으로 운영됩니다. 활동은 방학과 이어지는 학기를 묶은 반년
            단위로 진행되며, 1년 동안 활동하는 것이 원칙입니다.
          </SectionHead>
          <div className="grid gap-5 max-sm:gap-3">
            <figure className="reveal card p-8 max-sm:p-3">
              <TrackDiagram />
            </figure>
            <div className="grid grid-cols-2 gap-5 max-lg:grid-cols-1 max-sm:gap-3">
              <TrackCard label="Track 1" title="Junior 0.5년 + Senior 0.5년">
                딥러닝 입문 단계인 주니어로 반년 동안 지정된 교육과 활동을 이수합니다. 활동 점수가
                기준을 넘으면 시니어로 승급해 남은 반년을 시니어로 활동합니다.
              </TrackCard>
              <TrackCard label="Track 2" title="Senior 1년">
                이미 딥러닝 기초를 갖춘 학회원이 처음부터 시니어로 1년 동안 심화 학술 활동과
                프로젝트를 이끕니다.
              </TrackCard>
              <TrackCard label="After 1 Year" title="OB 수료" className="col-span-full">
                1년을 마친 학회원은 OB로 수료합니다. 이후에도 회비를 내면 활동 OB로 정기활동에
                자율적으로 참여할 수 있습니다.
              </TrackCard>
            </div>
          </div>
        </div>
      </Section>

      <Section soft>
        <div className="site-container">
          <SectionHead eyebrow="Roles" title="직급별 활동 구성" />
          <div className="grid grid-cols-2 gap-5 max-lg:grid-cols-1 max-sm:gap-3">
            <CurriculumCard
              eyebrow="Junior"
              title="딥러닝 기초를 다지는 입문 과정"
              pills={juniorPills}
              pillsLabel="주니어 활동"
            >
              방학에는 {deepIntoDeep}으로 딥러닝 기초 이론을 체계적으로 배우고, {juniorMomentum}에서
              논문을 읽고 발표합니다. 학기에는 기술학술부가 발제한 프로젝트 하나를 팀으로 진행하고,
              JUNIORTHON과 AIKUTHON에 참가합니다.
            </CurriculumCard>
            <CurriculumCard
              eyebrow="Senior"
              title="논문 리뷰와 프로젝트를 이끄는 심화 과정"
              pills={seniorPills}
              pillsLabel="시니어 활동"
            >
              {seniorMomentum}과 {seminar} 발표를 맡고, 방학과 학기마다 프로젝트를 하나씩
              진행합니다. 프로젝트는 시니어 전원이 주제를 발제하고 투표로 팀을 꾸립니다. 또한 집행부
              부서(기획집행부, 재정총무부, 대외협력부, 홍보전략부, 기술학술부) 중 한 곳에 소속되어
              학회 운영을 함께합니다.
            </CurriculumCard>
          </div>
        </div>
      </Section>

      <Section>
        <div className="site-container">
          <SectionHead eyebrow="Regular Activities" title="AIKU 정기활동">
            모든 정기활동과 행사는 대면으로 진행하며 참석이 원칙입니다. 출결은 활동 점수로
            관리합니다.
          </SectionHead>
          <div className="grid gap-5 max-sm:gap-3" role="group" aria-label="AIKU 주간 활동">
            <CalendarRow label="방학 중" title={`직급별 세션과 공통 ${seminar}`}>
              {deepintodeep?.vacation ? (
                <CalendarLane
                  audience="Junior"
                  activity={deepIntoDeep}
                  href={activity("deepintodeep")}
                  when={meetingTime(deepintodeep?.vacation)}
                >
                  딥러닝 기초 이론과 응용 방법론을 열두 번에 걸쳐 체계적으로 배웁니다.
                </CalendarLane>
              ) : null}
              {momentum?.vacation ? (
                <CalendarLane
                  audience="Senior"
                  activity={seniorMomentum}
                  href={activity("momentum")}
                  when={meetingTime(momentum?.vacation)}
                >
                  논문 내용 자체에 집중하는 심화 리뷰를 진행합니다.
                </CalendarLane>
              ) : null}
              {juniormomentum?.vacation ? (
                <CalendarLane
                  audience="Junior"
                  activity={juniorMomentum}
                  href={activity("momentum")}
                  when={meetingTime(juniormomentum?.vacation)}
                >
                  논문을 함께 읽고 돌아가며 리뷰를 발표합니다.
                </CalendarLane>
              ) : null}
              <CalendarLane
                audience="Senior"
                activity="Senior Project"
                href={activity("project")}
                when="방학 동안"
              >
                팀 프로젝트 하나를 진행하고, 방학 마지막 {seminar}에서 결과를 발표합니다.
              </CalendarLane>
              {seminars?.vacation ? (
                <CalendarLane
                  audience="All Members"
                  activity={seminar}
                  href={activity("seminar")}
                  when={meetingTime(seminars?.vacation)}
                >
                  주니어와 시니어가 함께 모여 지식을 공유하고 한 주간의 활동을 점검합니다.
                </CalendarLane>
              ) : null}
            </CalendarRow>

            <CalendarRow label="학기 중" title={`직급별 세션과 공통 ${seminar}`}>
              {juniormomentum?.term ? (
                <CalendarLane
                  audience="Junior"
                  activity={juniorMomentum}
                  href={activity("momentum")}
                  when={meetingTime(juniormomentum?.term)}
                >
                  방학에 이어 논문 리뷰를 계속합니다.
                </CalendarLane>
              ) : null}
              {momentum?.term ? (
                <CalendarLane
                  audience="Senior"
                  activity={seniorMomentum}
                  href={activity("momentum")}
                  when={meetingTime(momentum?.term)}
                >
                  {termTogether
                    ? `${juniorMomentum}과 같은 시간에 따로 진행합니다.`
                    : "방학에 이어 심화 리뷰를 계속합니다."}
                </CalendarLane>
              ) : null}
              <CalendarLane
                audience="Junior"
                activity="Junior Project"
                href={activity("project")}
                when="학기 동안"
              >
                기술학술부가 발제한 프로젝트 하나를 팀으로 진행합니다.
              </CalendarLane>
              <CalendarLane
                audience="Senior"
                activity="Senior Project"
                href={activity("project")}
                when="학기 동안"
              >
                시니어가 직접 발제한 주제로 팀을 꾸려 프로젝트 하나를 진행합니다.
              </CalendarLane>
              {seminars?.term ? (
                <CalendarLane
                  audience="All Members"
                  activity={seminar}
                  href={activity("seminar")}
                  when={meetingTime(seminars?.term)}
                >
                  전 학회원이 함께 모여 딥러닝 지식을 공유합니다. 학기 말 정기 Conference에서 Junior
                  Project와 Senior Project의 결과를 발표합니다.
                </CalendarLane>
              ) : null}
            </CalendarRow>
          </div>
        </div>
      </Section>
    </>
  );
}
