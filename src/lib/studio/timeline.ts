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

/** Whether the last day of a session, or of any entry of the calendar, is behind `today`. */
export const isOver = (entry: { date: string; until: string | null }, today: string) =>
  (entry.until ?? entry.date) < today;

type HeldSession = { date: string; until: string | null; number: number | null };

/** The order sessions are held in, for a sort: by day, and by number where a day has two. */
export const asHeld = (a: HeldSession, b: HeldSession) =>
  a.date.localeCompare(b.date) || (a.number ?? 0) - (b.number ?? 0);

/**
 * Where a program stands: its next session, null when none is planned, and the one to
 * turn to, which is then its last.
 */
export function standing<T extends HeldSession>(
  sessions: readonly T[],
  today: string,
): { next: T | null; target: T | null } {
  const held = sessions.toSorted(asHeld);
  const next = held.find((session) => !isOver(session, today)) ?? null;
  return { next, target: next ?? held.at(-1) ?? null };
}

/**
 * The sessions of one season that have come up so far: every one whose day is
 * over, and the next. The one after that comes up at the midnight that ends the
 * next one's day.
 */
export function sessionsSoFar<T extends HeldSession>(sessions: T[], today: string): T[] {
  const { next } = standing(sessions, today);
  return sessions.filter((session) => isOver(session, today) || session === next);
}

/** A program's run as its page opens on it: of the season its next session is in, else its last. */
export function currentRun(
  sessions: readonly (HeldSession & { season: string })[],
  today: string,
): ProgramRun {
  const { next, target } = standing(sessions, today);
  return {
    season: target?.season ?? null,
    sessions: sessions.filter((session) => session.season === target?.season).length,
    next: next?.date ?? null,
  };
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
