import { addDays, DAY_MS, daysUntil, formatDay, koreanMidnight } from "@/lib/time/days";

import type { Aikuthon } from "./types";

/**
 * Where a contest stands, as its card says it:
 * announced (before applications open, or before the day when there are none),
 * applying, ready (applications closed, the day not yet), live (the days of
 * the contest), done (over: its results, announced at its end, are shown for a
 * while); none before and after it is announced.
 */
export type AikuthonPhase = "none" | "announced" | "applying" | "ready" | "live" | "done";

/** The contests a page may announce, and when the page looked them up (ms): the page as built shows that moment. */
export type AikuthonNotice = { events: Aikuthon[]; checkedAt: number };

type Scheduled = Pick<Aikuthon, "startsOn" | "endsOn" | "datePrecision" | "schedule">;

/** How long before and after a contest the site announces it, unless its days say otherwise. */
export const ANNOUNCED_DAYS = 7;

/** The last day of the contest itself. */
const lastDay = (event: Scheduled) => event.endsOn ?? event.startsOn;

/**
 * The first and last day the contest is announced: as stored, or a week
 * before applications open (before the day without them) and a week after
 * the contest. None for a contest known only by its month.
 */
export function announcementDays(event: Scheduled): { from: string; until: string } | null {
  if (event.datePrecision !== "day") return null;
  const { schedule } = event;
  return {
    from:
      schedule.announcedFrom ?? addDays(schedule.applyStartDay ?? event.startsOn, -ANNOUNCED_DAYS),
    until: schedule.announcedUntil ?? addDays(lastDay(event), ANNOUNCED_DAYS),
  };
}

/**
 * The moments the phase changes, each a Korean midnight, with the phase that
 * begins there, in order. A day runs from its 00:00 to the midnight after
 * 23:59, so the last day of a span is followed by its next midnight.
 */
function steps(event: Scheduled): { at: number; phase: AikuthonPhase }[] {
  const days = announcementDays(event);
  if (!days) return [];
  const { schedule } = event;
  const list: { at: number; phase: AikuthonPhase }[] = [
    { at: koreanMidnight(days.from), phase: "announced" },
  ];
  const starts = koreanMidnight(event.startsOn);
  if (schedule.applyStartDay && schedule.applyCloseDay) {
    list.push({ at: koreanMidnight(schedule.applyStartDay), phase: "applying" });
    // Applications that close on the day itself run until the contest begins.
    const closed = koreanMidnight(schedule.applyCloseDay) + DAY_MS;
    if (closed < starts) list.push({ at: closed, phase: "ready" });
  }
  list.push({ at: starts, phase: "live" });
  list.push({ at: koreanMidnight(lastDay(event)) + DAY_MS, phase: "done" });
  list.push({ at: koreanMidnight(days.until) + DAY_MS, phase: "none" });
  return list;
}

/** Where the contest stands at `now` (milliseconds). */
export function aikuthonPhase(event: Scheduled, now: number): AikuthonPhase {
  let phase: AikuthonPhase = "none";
  for (const step of steps(event)) if (step.at <= now) phase = step.phase;
  return phase;
}

/** The next moment the contest's phase changes after `now`, or null once it is no longer announced. */
export function nextAikuthonChange(event: Scheduled, now: number): number | null {
  return steps(event).find((step) => step.at > now)?.at ?? null;
}

/**
 * The number the badge counts: days to applications (or the day) while
 * announced, to the close while applying, to the day while ready, which day
 * of the contest it is while live (1 on the first); null when done or not
 * announced.
 */
export function aikuthonCountdown(
  event: Scheduled,
  phase: AikuthonPhase,
  now: number,
): number | null {
  const { schedule } = event;
  switch (phase) {
    case "announced":
      return daysUntil(schedule.applyStartDay ?? event.startsOn, now);
    case "applying":
      return schedule.applyCloseDay ? daysUntil(schedule.applyCloseDay, now) : null;
    case "ready":
      return daysUntil(event.startsOn, now);
    case "live":
      return 1 - daysUntil(event.startsOn, now);
    default:
      return null;
  }
}

/**
 * The contest to announce at `now`: of those announced, the one announced
 * first (the nearer one when two overlap); null when there is none.
 */
export function announcedAikuthon<T extends Scheduled>(
  events: readonly T[],
  now: number,
): T | null {
  let chosen: T | null = null;
  let chosenFrom = "";
  for (const event of events) {
    if (aikuthonPhase(event, now) === "none") continue;
    const from = announcementDays(event)!.from;
    if (!chosen || from < chosenFrom) {
      chosen = event;
      chosenFrom = from;
    }
  }
  return chosen;
}

/** The next moment any of these contests changes phase, or null. */
export function nextAnnouncementChange(events: readonly Scheduled[], now: number): number | null {
  const moments = events
    .map((event) => nextAikuthonChange(event, now))
    .filter((moment): moment is number => moment !== null);
  return moments.length ? Math.min(...moments) : null;
}

/** "2월 26일 (목)에", or "2월 26일 (목)부터 2월 27일 (금)까지" for a contest over several days. */
export function contestDaysPhrase(event: Pick<Aikuthon, "startsOn" | "endsOn">): string {
  if (!event.endsOn || event.endsOn === event.startsOn) return `${formatDay(event.startsOn)}에`;
  return `${formatDay(event.startsOn)}부터 ${formatDay(event.endsOn)}까지`;
}

/** "2월 2일 (월)부터 2월 15일 (일) 23:59까지", or null without application days. */
export function applyPeriodPhrase(event: Scheduled): string | null {
  const { applyStartDay, applyCloseDay } = event.schedule;
  if (!applyStartDay || !applyCloseDay) return null;
  return `${formatDay(applyStartDay)}부터 ${formatDay(applyCloseDay)} 23:59까지`;
}

/** What the badge calls each phase. */
export const STAGE_LABELS: Record<Exclude<AikuthonPhase, "none">, string> = {
  announced: "개최 예정",
  applying: "참가 신청 중",
  ready: "신청 마감",
  live: "진행 중",
  done: "결과 발표",
};

/** What the badge counts (aikuthonCountdown), in words; null when it counts nothing. */
export function stageCountdown(
  event: Scheduled,
  phase: AikuthonPhase,
  count: number | null,
): string | null {
  if (count === null) return null;
  switch (phase) {
    case "announced":
      if (event.schedule.applyStartDay) return count <= 1 ? "내일 신청 시작" : `신청 ${count}일 전`;
      return count <= 1 ? "내일 시작" : `D-${count}`;
    case "applying":
      return count === 0 ? "오늘 마감" : `마감 ${count}일 전`;
    case "ready":
      return count <= 1 ? "내일 시작" : `D-${count}`;
    case "live":
      return event.endsOn && event.endsOn !== event.startsOn ? `${count}일차` : "오늘";
    default:
      return null;
  }
}
