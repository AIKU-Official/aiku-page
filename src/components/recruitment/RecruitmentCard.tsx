"use client";

import { NoticeCard } from "@/components/ui/NoticeCard";
import {
  daysToNextStep,
  nextPhaseChange,
  type Recruitment,
  type RecruitmentNotice,
  recruitmentPeriod,
  recruitmentPhase,
  type RecruitmentPhase,
} from "@/lib/recruitment/phase";
import { instagramUrl } from "@/lib/site";
import { formatDay } from "@/lib/time/days";
import { useTimedState } from "@/lib/ui/use-timed-state";

import { ManageRecruitment } from "./ManageRecruitment";

/**
 * "open|3": the round's phase and the days to its next step (opening while
 * upcoming, closing while open, the results while closed; empty when there is
 * none to count to); one string so React can compare it.
 */
const stateAt = (round: Recruitment | null, now: number) => {
  const phase = recruitmentPhase(round, now);
  return `${phase}|${daysToNextStep(round, phase, now) ?? ""}`;
};

const nextChange = (round: Recruitment | null, now: number) =>
  round ? nextPhaseChange(round, now) : null;

/** Where the round stands, kept in step with the clock (useTimedState). */
function useRoundState({ round, checkedAt }: RecruitmentNotice) {
  const [phase, days] = useTimedState(round, stateAt, nextChange, checkedAt).split("|");
  return { phase: phase as RecruitmentPhase, days: days === "" ? null : Number(days) };
}

/** What the card says in each phase of a round. */
function copyFor(round: Recruitment | null, phase: RecruitmentPhase, days: number | null) {
  if (round && phase === "upcoming") {
    return {
      badge: `${round.generation}기 모집 예정`,
      countdown: (days ?? 0) <= 1 ? "내일 시작" : `시작 ${days}일 전`,
      title: `AIKU ${round.generation}기 모집이 시작될 예정입니다.`,
      body: `아직 지원 기간이 아닙니다. ${recruitmentPeriod(round)} 지원할 수 있습니다.`,
      apply: false,
    };
  }
  if (round && phase === "open") {
    return {
      badge: `${round.generation}기 모집 중`,
      countdown: (days ?? 0) === 0 ? "오늘 마감" : `마감 ${days}일 전`,
      title: `AIKU ${round.generation}기 학회원을 모집합니다.`,
      body: `${recruitmentPeriod(round)} 지원할 수 있습니다.`,
      apply: true,
    };
  }
  if (round && phase === "closed") {
    // With a results day the card counts down to it, says so on the day, and
    // then that the results are out; without one it thanks and points ahead.
    const results = round.recruitingFinalDay;
    const ahead = results !== null && days !== null ? days : null;
    return {
      badge: `${round.generation}기 모집 마감`,
      countdown:
        ahead === null || ahead < 0 ? null : ahead === 0 ? "오늘 발표" : `발표 ${ahead}일 전`,
      title: `AIKU ${round.generation}기 지원이 마감되었습니다.`,
      body:
        results === null || ahead === null
          ? "관심 가져 주셔서 감사합니다. 이번에 지원하지 못하셨다면 다음 기수 모집 때 지원해 주세요."
          : ahead > 0
            ? `최종 합격자는 ${formatDay(results)}에 발표합니다. 결과는 지원하신 연락처로 개별적으로 안내해 드립니다.`
            : ahead === 0
              ? "오늘 최종 합격자를 발표합니다. 결과는 지원하신 연락처로 개별적으로 안내해 드립니다."
              : "최종 합격자 발표를 마쳤습니다. 지원해 주셔서 감사합니다.",
      apply: false,
    };
  }
  return {
    badge: "Recruitment",
    countdown: null,
    title: "현재 정규 모집 기간이 아닙니다.",
    body: "다음 모집 공지가 확정되면 지원 기간, 대상, 지원 링크, 선발 절차를 이곳과 공식 채널에 업데이트합니다.",
    apply: false,
  };
}

/**
 * The recruiting card, one for the home page and Contact. A round is
 * announced before applications open ("시작될 예정입니다"), invites applications
 * while open, and says they have closed until its announcement ends; the
 * days come from the round's row. Contact always shows the card (saying no
 * round is open when there is none); the home page only while a round is
 * announced.
 */
export function RecruitmentCard({
  notice,
  announcedOnly = false,
  className,
}: {
  notice: RecruitmentNotice;
  /** Show nothing while no round is announced (the home page). */
  announcedOnly?: boolean;
  /** Grid placement only. */
  className?: string;
}) {
  const { round } = notice;
  const { phase, days } = useRoundState(notice);
  if (announcedOnly && phase === "none") return null;
  const copy = copyFor(round, phase, days);

  return (
    <NoticeCard
      label="모집 안내"
      badge={copy.badge}
      countdown={copy.countdown}
      manage={<ManageRecruitment round={round} />}
      title={copy.title}
      action={
        copy.apply && round
          ? { href: round.applyUrl, label: "지원하기" }
          : { href: instagramUrl, label: "공지 채널 보기" }
      }
      className={className}
    >
      {copy.body}
    </NoticeCard>
  );
}
