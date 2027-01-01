import type { Metadata } from "next";

import { PageHero } from "@/components/layout/PageHero";
import { RecruitmentCard } from "@/components/recruitment/RecruitmentCard";
import { Eyebrow } from "@/components/ui/Eyebrow";
import { ArrowUpRightIcon } from "@/components/ui/icons";
import { Section, SectionHead } from "@/components/ui/Section";
import { RecruitmentRepository } from "@/lib/recruitment/repository";
import { contactChannels } from "@/lib/site";
import { MeetingRepository } from "@/lib/studio/meeting-repository";
import { type Meetings, meetingTime, throughYear } from "@/lib/studio/meetings";

export const metadata: Metadata = {
  title: "Contact",
  description: "AIKU 모집 안내와 공식 채널을 확인하세요.",
  alternates: { canonical: "/contact" },
};

// Refreshed on demand after admin edits; hourly as a safety net.
export const revalidate = 3600;

/** "매주 화·목 16:00–18:00". */
const weekly = (meetings: Meetings, kind: string) =>
  throughYear(meetings[kind], (meeting) => `매주 ${meetingTime(meeting)}`);

/** Who may apply: everyone, then each rank. */
const eligibility = (meetings: Meetings) => [
  {
    eyebrow: "All Applicants",
    title: "공통 자격",
    items: [
      "고려대학교 서울캠퍼스 재학생 및 휴학생 (학부·대학원, 학과 무관)",
      `Seminar(${weekly(meetings, "seminar")})와 직급별 Momentum에 참여할 수 있는 분`,
      "1년 이상 활동할 수 있는 분 (첫 반년 이후에는 사유가 있을 경우 휴회 가능)",
      "선형대수학·통계학 지식을 갖추고 Python을 능숙하게 다룰 수 있는 분",
    ],
  },
  {
    eyebrow: "Junior",
    title: "주니어",
    items: [
      "딥러닝에 대한 기초 지식을 갖추고, 딥러닝 학습에 뚜렷한 열의와 관심을 지닌 분",
      "딥러닝 모델을 다뤄 본 경험이 있으며, 기초 이론을 보다 깊이 학습하고자 하는 분",
      `방학 중 DeepIntoDeep(${weekly(meetings, "deepintodeep")})에 성실히 참여할 수 있는 분`,
    ],
  },
  {
    eyebrow: "Senior",
    title: "시니어",
    items: [
      "학부 수준의 딥러닝 강의를 수강하여 그 내용을 충분히 이해하고 있거나, 딥러닝 전반에 대한 지식을 갖춘 분",
      "PyTorch로 딥러닝 모델을 직접 구현해 보았거나 프로젝트 경험이 있는 분",
      "딥러닝 논문을 읽고 공부해 본 경험이 있는 분",
      "Senior Project를 발제·리드하고 Seminar·Senior Momentum 발표를 맡을 역량을 갖춘 분",
    ],
  },
];

export default async function ContactPage() {
  const [recruitment, meetings] = await Promise.all([
    new RecruitmentRepository().announced(),
    new MeetingRepository().all(),
  ]);

  return (
    <>
      <PageHero
        eyebrow="Contact"
        title="AIKU Contact"
        lead="모집 안내, 공식 채널, 문의 메일을 한곳에서 확인할 수 있습니다."
      />

      <Section>
        <div className="site-container">
          <RecruitmentCard notice={recruitment} className="reveal" />
        </div>
      </Section>

      <Section className="pt-0 max-lg:pt-0">
        <div className="site-container">
          <SectionHead eyebrow="Eligibility" title="지원 자격">
            선발은 1차 서류 평가와 2차 직급별 서술형 문제 및 면접으로 진행되며, 지원한 직급과 다른
            직급으로 합격할 수 있습니다. 합격 후 OT나 MT에 참석하지 않으면 합격이 취소됩니다. 질병,
            경조사, 시험, 예비군처럼 증빙할 수 있는 사유는 예외입니다.
          </SectionHead>
          <div className="grid grid-cols-3 gap-5 max-lg:grid-cols-1 max-sm:gap-3">
            {eligibility(meetings).map((group) => (
              <article key={group.eyebrow} className="reveal card p-7 max-sm:p-5">
                <Eyebrow spacing="tight">{group.eyebrow}</Eyebrow>
                <h3>{group.title}</h3>
                <ul className="mt-4 grid list-disc gap-2 pl-5 text-pretty text-body marker:text-line-strong max-sm:mt-3">
                  {group.items.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </div>
      </Section>

      <Section className="pt-0 max-lg:pt-0">
        <div className="site-container">
          <SectionHead eyebrow="Channels" title="공식 채널" />
          <ul className="reveal divide-y divide-soft-line overflow-hidden card">
            {contactChannels.map((channel) => (
              <li key={channel.label}>
                <a
                  href={channel.href}
                  {...(channel.href.startsWith("mailto:")
                    ? {}
                    : { target: "_blank", rel: "noreferrer" })}
                  className="group grid grid-cols-[140px_minmax(0,0.9fr)_minmax(0,1fr)_20px] items-center gap-6 px-7 py-5 transition-colors hover:bg-surface-soft max-sm:grid-cols-[minmax(0,1fr)_20px] max-sm:gap-x-3 max-sm:gap-y-0.5 max-sm:px-4 max-sm:py-3.5"
                >
                  <span className="text-eyebrow text-green-700 uppercase max-sm:col-span-2">
                    {channel.label}
                  </span>
                  <strong className="font-semibold wrap-anywhere text-ink">{channel.name}</strong>
                  <span className="text-muted max-sm:order-last max-sm:col-span-2">
                    {channel.description}
                  </span>
                  <ArrowUpRightIcon className="size-5 text-line-strong transition-[color,translate] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-green-700" />
                </a>
              </li>
            ))}
          </ul>
        </div>
      </Section>
    </>
  );
}
