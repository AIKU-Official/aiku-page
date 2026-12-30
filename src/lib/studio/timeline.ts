// The Studio timeline: four weeks of days, Monday first, with each day's
// events in one lane per program, and where the programs' sessions stand on it.
// Pure, safe to import anywhere.

import { pointsPeriod, type SeasonTerm } from "@/lib/seasons/name";
import { addDays, toDate } from "@/lib/time/days";

import type { ProgramRun } from "./types";

export const TIMELINE_DAYS = 28;

export type TimelineDay = { iso: string; day: number; weekday: number; monthStart: boolean };

export function timelineDays(start: string, count = TIMELINE_DAYS): TimelineDay[] {
  return Array.from({ length: count }, (_, index) => {
    const iso = addDays(start, index);
    const date = toDate(iso);
    return {
      iso,
      day: date.getUTCDate(),
      weekday: date.getUTCDay(),
      monthStart: date.getUTCDate() === 1,
    };
  });
}

/** "11월 9일 – 12월 6일". */
export function rangeLabel(start: string, count = TIMELINE_DAYS): string {
  const label = (iso: string) => {
    const date = toDate(iso);
    return `${date.getUTCMonth() + 1}월 ${date.getUTCDate()}일`;
  };
  return `${label(start)} – ${label(addDays(start, count - 1))}`;
}

/** The id of a session's row on its program page, "session-2026-11-19", for direct links. */
export const sessionAnchor = (iso: string) => `session-${iso}`;

/**
 * The sessions of one season that have come up so far: every one whose day is
 * over, and the next. The one after that comes up at the midnight that ends the
 * next one's day.
 */
export function sessionsSoFar<T extends { date: string; until: string | null }>(
  sessions: T[],
  today: string,
): T[] {
  const over = (session: T) => (session.until ?? session.date) < today;
  const next = sessions
    .filter((session) => !over(session))
    .reduce<T | null>((a, b) => (a && a.date <= b.date ? a : b), null);
  return sessions.filter((session) => over(session) || session === next);
}

/** A program's newest run, from the days and seasons of all its sessions; a smaller `seasonOrder` is newer. */
export function newestRun(
  sessions: readonly { date: string; season: string; seasonOrder: number }[],
  today: string,
): ProgramRun {
  const [newest] = sessions.toSorted((a, b) => a.seasonOrder - b.seasonOrder);
  const run = sessions.filter((session) => session.season === newest?.season);
  const [next] = run
    .map((session) => session.date)
    .filter((date) => date >= today)
    .sort();
  return { season: newest?.season ?? null, sessions: run.length, next: next ?? null };
}

/**
 * The first day of the half-year a season is in (winter with 1, summer with 2), from
 * which the Dashboard's calendar is read: a program run of this season may begin in the
 * break before it, as the 26-2 Seminar begins in July.
 */
export function halfYearStart(
  seasons: readonly { name: string; startsOn: string }[],
  current: { year: number; term: SeasonTerm; startsOn: string },
): string {
  const half: readonly string[] = pointsPeriod(current.year, current.term).seasons;
  return seasons
    .filter((season) => half.includes(season.name))
    .reduce((first, { startsOn }) => (startsOn < first ? startsOn : first), current.startsOn);
}
