"use client";

import clsx from "clsx";
import { useCallback, useSyncExternalStore } from "react";

import { ButtonLink } from "@/components/ui/Button";
import { ArrowUpRightIcon } from "@/components/ui/icons";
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

/**
 * Where the round stands, checked in the browser so the card changes on time
 * between page rebuilds: at the moment the phase changes, each minute (for
 * the days left) and when the tab comes back. The page as built shows the
 * state when it was built (`checkedAt`) until it hydrates.
 */
function useRoundState({ round, checkedAt }: RecruitmentNotice) {
  const subscribe = useCallback(
    (change: () => void) => {
      if (!round) return () => {};
      let timer = 0;
      const arm = () => {
        const next = nextPhaseChange(round, Date.now());
        if (next === null) return;
        // A timeout cannot wait longer than about 24 days; it re-arms.
        timer = window.setTimeout(
          () => {
            change();
            arm();
          },
          Math.min(next - Date.now() + 50, 2 ** 31 - 1),
        );
      };
      arm();
      const minute = window.setInterval(change, 60_000);
      document.addEventListener("visibilitychange", change);
      return () => {
        window.clearTimeout(timer);
        window.clearInterval(minute);
        document.removeEventListener("visibilitychange", change);
      };
    },
    [round],
  );
  const state = useSyncExternalStore(
    subscribe,
    () => stateAt(round, Date.now()),
    () => stateAt(round, checkedAt),
  );
  const [phase, days] = state.split("|");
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
    <section
      aria-label="모집 안내"
      className={clsx(
        "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-8 overflow-hidden card bg-linear-to-br from-green-50 to-surface p-10 max-lg:grid-cols-1 max-sm:gap-5 max-sm:p-5",
        className,
      )}
    >
      <div>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="inline-flex h-8 items-center gap-2 rounded-full bg-surface px-3 text-label text-green-800 ring-1 ring-green-500/30 ring-inset">
            <span aria-hidden="true" className="size-1.5 rounded-full bg-green-500" />
            {copy.badge}
            {copy.countdown ? (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-semibold">{copy.countdown}</span>
              </>
            ) : null}
          </span>
          <ManageRecruitment round={round} />
        </div>
        <h2 className="mt-4">{copy.title}</h2>
        <p className="mt-3 max-w-[640px] text-muted">{copy.body}</p>
      </div>
      {copy.apply && round ? (
        <ButtonLink href={round.applyUrl} variant="dark" fullWidthOnMobile={false}>
          지원하기
          <ArrowUpRightIcon className="size-4" />
        </ButtonLink>
      ) : (
        <ButtonLink href={instagramUrl} variant="dark" fullWidthOnMobile={false}>
          공지 채널 보기
          <ArrowUpRightIcon className="size-4" />
        </ButtonLink>
      )}
    </section>
  );
}
