import { DAY_MS, daysBetween, formatDay, todayInKorea } from "@/lib/time/days";

/** A recruiting round as the public pages show it (a row of `recruitments`). */
export type Recruitment = {
  /** The "9" of the 9기 being recruited. */
  generation: number;
  /** ISO dates, Korean time, in this order: announced from, the official days of the round, announced until. */
  announcedFrom: string;
  recruitingStartDay: string;
  recruitingCloseDay: string;
  announcedUntil: string;
  /** An ISO date between the close and the end of the announcement; null while not decided. */
  recruitingFinalDay: string | null;
  applyUrl: string;
};

/** The round a page shows, and when the page looked it up (ms): the page as built shows that moment. */
export type RecruitmentNotice = { round: Recruitment | null; checkedAt: number };

/**
 * none: nothing to announce (no round, not announced yet, or over);
 * upcoming: announced, applications not open yet; open: applications open;
 * closed: applications closed, still announced.
 */
export type RecruitmentPhase = "none" | "upcoming" | "open" | "closed";

// A round's days are Korean days: each runs from 00:00 to the end of 23:59
// (the midnight that follows).
const koreanMidnight = (iso: string) => Date.parse(`${iso}T00:00:00+09:00`);

/** The moments the phase changes, in order: announced, opens, closes, no longer announced. */
const boundaries = (round: Recruitment) => [
  koreanMidnight(round.announcedFrom),
  koreanMidnight(round.recruitingStartDay),
  koreanMidnight(round.recruitingCloseDay) + DAY_MS,
  koreanMidnight(round.announcedUntil) + DAY_MS,
];

const PHASES: RecruitmentPhase[] = ["none", "upcoming", "open", "closed", "none"];

/** Where the round stands at `now` (milliseconds). */
export function recruitmentPhase(round: Recruitment | null, now: number): RecruitmentPhase {
  if (!round) return "none";
  return PHASES[boundaries(round).filter((moment) => moment <= now).length];
}

/** The next moment the phase changes after `now`, or null once the round is over. */
export function nextPhaseChange(round: Recruitment, now: number): number | null {
  return boundaries(round).find((moment) => moment > now) ?? null;
}

/** Whole days from today to `day`, counted by Korean dates: 0 on the day itself. */
export const daysUntil = (day: string, now: number) => daysBetween(todayInKorea(now), day);

/**
 * Whole days to the round's next step: to opening while upcoming, to the
 * close while open, to the results while closed; null when there is no next
 * step to count to (no round, or closed without a results day).
 */
export function daysToNextStep(
  round: Recruitment | null,
  phase: RecruitmentPhase,
  now: number,
): number | null {
  if (!round) return null;
  if (phase === "upcoming") return daysUntil(round.recruitingStartDay, now);
  if (phase === "open") return daysUntil(round.recruitingCloseDay, now);
  if (phase === "closed" && round.recruitingFinalDay)
    return daysUntil(round.recruitingFinalDay, now);
  return null;
}

/** "12월 11일 (금)부터 1월 3일 (일) 23:59까지". */
export const recruitmentPeriod = (round: Recruitment) =>
  `${formatDay(round.recruitingStartDay)}부터 ${formatDay(round.recruitingCloseDay)} 23:59까지`;
