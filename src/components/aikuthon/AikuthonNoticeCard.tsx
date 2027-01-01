"use client";

import { Fragment } from "react";

import { NoticeCard, type NoticeAction } from "@/components/ui/NoticeCard";
import { RankPill } from "@/components/ui/ranks";
import { aikuthonAnchor } from "@/lib/aikuthons/anchor";
import { announcedFacts } from "@/lib/aikuthons/facts";
import {
  type AikuthonNotice,
  applyPeriodPhrase,
  contestDaysPhrase,
  STAGE_LABELS,
  stageCountdown,
} from "@/lib/aikuthons/schedule";
import type { Aikuthon } from "@/lib/aikuthons/types";
import { useAnnounced } from "@/lib/aikuthons/use-announced";
import { subjectParticle } from "@/lib/ui/korean";

import { ManageAikuthon } from "./ManageAikuthon";

/** The winning teams in one line each rank: the medal, then the teams (or their people). */
function Winners({ event }: { event: Aikuthon }) {
  const ranks = [...new Set(event.awards.map((award) => award.rank))];
  return (
    <span className="flex flex-wrap items-baseline gap-x-4 gap-y-1.5">
      {ranks.map((rank) => {
        const teams = event.awards.filter((award) => award.rank === rank);
        return (
          <span key={rank} className="inline-flex items-baseline gap-2">
            <RankPill rank={rank} prize={teams[0].prize} />
            <span className="font-semibold text-ink">
              {teams.map((award, index) => (
                <Fragment key={award.teamName || index}>
                  {index > 0 ? ", " : null}
                  {award.teamName || award.people.map((person) => person.name).join(", ")}
                </Fragment>
              ))}
            </span>
          </span>
        );
      })}
    </span>
  );
}

/**
 * A coming AIKUTHON, announced on the home page and the Dashboard from a week before
 * applications open until a week after the contest, as the recruiting card announces a
 * round (NoticeCard): what kind of contest it is, applications, the days left, which day
 * of the contest it is, then the winners, announced at its end. Its button leads to the
 * contest's card on AIKUTHON (or to the application form, or the competition's page while
 * it runs). Nothing while no contest is announced. On AIKUTHON itself the contest's own
 * card says the same (AikuthonStage).
 */
export function AikuthonNoticeCard({
  notice,
  className,
}: {
  notice: AikuthonNotice;
  /** Grid placement only. */
  className?: string;
}) {
  const announced = useAnnounced(notice);
  if (!announced) return null;
  const { event, phase, count } = announced;

  const name = event.name;
  const particle = subjectParticle(name);
  const days = contestDaysPhrase(event);
  const applyPeriod = applyPeriodPhrase(event);
  const page: NoticeAction = {
    href: `/aikuthon#${aikuthonAnchor(event)}`,
    label: phase === "done" ? "결과 보기" : "자세히 보기",
  };
  const facts = (
    <span className="mb-1 block text-small font-semibold text-body">{announcedFacts(event)}</span>
  );

  const copy: { title: string; body: React.ReactNode; action: NoticeAction | null } = (() => {
    switch (phase) {
      case "announced":
        return {
          title: `${name}${particle} 곧 열립니다.`,
          body: (
            <>
              {facts}
              {applyPeriod
                ? `대회는 ${days} 열립니다. 참가 신청은 ${applyPeriod} 받습니다.`
                : `대회는 ${days} 열립니다.`}
            </>
          ),
          action: page,
        };
      case "applying":
        return {
          title: `${name} 참가 신청을 받습니다.`,
          body: (
            <>
              {facts}
              {`${applyPeriod} 신청할 수 있습니다. 대회는 ${days} 열립니다.`}
            </>
          ),
          // A JUNIORTHON without a form of its own takes applications on its card.
          action: event.schedule.applyUrl
            ? { href: event.schedule.applyUrl, label: "참가 신청" }
            : event.kind === "juniorthon"
              ? { ...page, label: "참가 신청" }
              : page,
        };
      case "ready":
        return {
          title: `${name}${particle} 곧 열립니다.`,
          body: (
            <>
              {facts}
              {`참가 신청을 마쳤습니다. 대회는 ${days} 열립니다.`}
            </>
          ),
          action: page,
        };
      case "live":
        return {
          title: `${name}${particle} 진행 중입니다.`,
          body: (
            <>
              {facts}
              {event.competitionUrl
                ? "제출과 순위는 대회 페이지에서 확인할 수 있습니다."
                : "참가자 여러분을 응원합니다."}
            </>
          ),
          action: event.competitionUrl
            ? { href: event.competitionUrl, label: "대회 페이지" }
            : page,
        };
      default:
        return {
          title: `${name} 결과`,
          body: event.awards.length ? (
            <Winners event={event} />
          ) : (
            "결과를 정리하고 있습니다. 참가해 주셔서 감사합니다."
          ),
          action: page,
        };
    }
  })();

  return (
    <NoticeCard
      label="AIKUTHON 안내"
      badge={STAGE_LABELS[phase]}
      countdown={stageCountdown(event, phase, count)}
      manage={<ManageAikuthon event={{ id: event.id, name: event.name }} />}
      title={
        <>
          {event.kind === "juniorthon" ? (
            <span role="img" aria-label="JUNIORTHON" title="JUNIORTHON">
              🌱{" "}
            </span>
          ) : null}
          {copy.title}
        </>
      }
      action={copy.action}
      className={className}
    >
      {copy.body}
    </NoticeCard>
  );
}
