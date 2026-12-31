"use client";

import { Fragment } from "react";

import { NoticeCard, type NoticeAction } from "@/components/ui/NoticeCard";
import { RankPill } from "@/components/ui/ranks";
import { aikuthonPath } from "@/lib/aikuthons/anchor";
import {
  aikuthonCountdown,
  aikuthonPhase,
  announcedAikuthon,
  applyPeriodPhrase,
  contestDaysPhrase,
  nextAnnouncementChange,
  type AikuthonNotice,
  type AikuthonPhase,
} from "@/lib/aikuthons/schedule";
import type { Aikuthon } from "@/lib/aikuthons/types";
import { formatDay } from "@/lib/time/days";
import { subjectParticle } from "@/lib/ui/korean";
import { useTimedState } from "@/lib/ui/use-timed-state";

import { ManageAikuthon } from "./ManageAikuthon";

/** "<id>|<phase>|<count>": the contest announced, where it stands and the badge's number; "" when none is. */
const stateAt = (events: Aikuthon[], now: number) => {
  const event = announcedAikuthon(events, now);
  if (!event) return "";
  const phase = aikuthonPhase(event, now);
  return `${event.id}|${phase}|${aikuthonCountdown(event, phase, now) ?? ""}`;
};

/** What the badge counts, in words. */
function countdownFor(event: Aikuthon, phase: AikuthonPhase, count: number | null): string | null {
  if (count === null) return null;
  switch (phase) {
    case "announced":
      if (event.schedule.applyOpensOn) return count <= 1 ? "내일 신청 시작" : `신청 ${count}일 전`;
      return count <= 1 ? "내일 시작" : `D-${count}`;
    case "applying":
      return count === 0 ? "오늘 마감" : `마감 ${count}일 전`;
    case "ready":
      return count <= 1 ? "내일 시작" : `D-${count}`;
    case "live":
      return event.endsOn && event.endsOn !== event.startsOn ? `${count}일차` : "오늘";
    case "judging":
      return count === 0 ? "오늘 발표" : `발표 ${count}일 전`;
    default:
      return null;
  }
}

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
 * A coming AIKUTHON, announced on the home page, the Dashboard, AIKUTHON and
 * the contest's own page from a week before applications open until a week
 * after its results, as the recruiting card announces a round (NoticeCard):
 * applications, the days left, which day of the contest it is, the results
 * day, then the winners. Nothing while no contest is announced. The schedule
 * comes from the contest's row; the moment from the browser's clock.
 */
export function AikuthonNoticeCard({
  notice,
  onOwnPage = false,
  className,
}: {
  notice: AikuthonNotice;
  /** On the contest's own page: no button that leads back to it. */
  onOwnPage?: boolean;
  /** Grid placement only. */
  className?: string;
}) {
  const state = useTimedState(notice.events, stateAt, nextAnnouncementChange, notice.checkedAt);
  if (!state) return null;
  const [id, phase, rawCount] = state.split("|") as [string, AikuthonPhase, string];
  const event = notice.events.find((candidate) => candidate.id === id);
  if (!event) return null;
  const count = rawCount === "" ? null : Number(rawCount);

  const name = event.name;
  const particle = subjectParticle(name);
  const days = contestDaysPhrase(event);
  const applyPeriod = applyPeriodPhrase(event);
  const page: NoticeAction | null = onOwnPage
    ? null
    : { href: aikuthonPath(event), label: phase === "done" ? "결과 보기" : "자세히 보기" };

  const copy: { badge: string; title: string; body: React.ReactNode; action: NoticeAction | null } =
    (() => {
      switch (phase) {
        case "announced":
          return {
            badge: "개최 예정",
            title: `${name}${particle} 곧 열립니다.`,
            body: applyPeriod
              ? `대회는 ${days} 열립니다. 참가 신청은 ${applyPeriod} 받습니다.`
              : `대회는 ${days} 열립니다.`,
            action: page,
          };
        case "applying":
          return {
            badge: "참가 신청 중",
            title: `${name} 참가 신청을 받습니다.`,
            body: `${applyPeriod} 신청할 수 있습니다. 대회는 ${days} 열립니다.`,
            action: event.schedule.applyUrl
              ? { href: event.schedule.applyUrl, label: "참가 신청" }
              : page,
          };
        case "ready":
          return {
            badge: "신청 마감",
            title: `${name}${particle} 곧 열립니다.`,
            body: `참가 신청을 마쳤습니다. 대회는 ${days} 열립니다.`,
            action: page,
          };
        case "live":
          return {
            badge: "진행 중",
            title: `${name}${particle} 진행 중입니다.`,
            body:
              [
                [event.venue && `장소 ${event.venue}`, event.metric && `평가 ${event.metric}`]
                  .filter(Boolean)
                  .join(" · "),
                event.competitionUrl ? "제출과 순위는 대회 페이지에서 확인할 수 있습니다." : "",
              ]
                .filter(Boolean)
                .join(". ") || "참가자 여러분을 응원합니다.",
            action: event.competitionUrl
              ? { href: event.competitionUrl, label: "대회 페이지" }
              : page,
          };
        case "judging":
          return {
            badge: "대회 종료",
            title: `${name}${particle} 끝났습니다.`,
            body: event.schedule.resultsOn
              ? count === 0
                ? "오늘 결과를 발표합니다. 참가해 주셔서 감사합니다."
                : `결과는 ${formatDay(event.schedule.resultsOn)}에 발표합니다. 참가해 주셔서 감사합니다.`
              : "참가해 주셔서 감사합니다.",
            action: page,
          };
        default:
          return {
            badge: "결과 발표",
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
      badge={copy.badge}
      countdown={countdownFor(event, phase, count)}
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
