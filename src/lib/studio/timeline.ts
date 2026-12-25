// The Studio timeline: four weeks of days, Monday first, with each day's
// events in one lane per program. Pure, safe to import anywhere.

export const TIMELINE_DAYS = 28;

const toDate = (iso: string) => new Date(`${iso}T00:00:00Z`);
const toIso = (date: Date) => date.toISOString().slice(0, 10);

export function addDays(iso: string, days: number): string {
  const date = toDate(iso);
  date.setUTCDate(date.getUTCDate() + days);
  return toIso(date);
}

/** The Monday of the week holding `iso`. */
export function weekStart(iso: string): string {
  const day = toDate(iso).getUTCDay();
  return addDays(iso, -((day + 6) % 7));
}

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

/** Today in Korea as "2026-11-13", the same on every device; or the Korean date at `now`. */
export const todayInKorea = (now: number | Date = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(now);

const DAY_MS = 86_400_000;

/** How near a day is: "지난 일정", "오늘", "6일 남음". `until` is the last day of an entry over several. */
export function dayDistance(date: string, today: string, until: string | null = null): string {
  if ((until ?? date) < today) return "지난 일정";
  if (date <= today) return "오늘";
  return `${Math.round((Date.parse(date) - Date.parse(today)) / DAY_MS)}일 남음`;
}

/** The id of a session's row on its program page, "session-2026-11-19", for direct links. */
export const sessionAnchor = (iso: string) => `session-${iso}`;

/** The last day of the month `months` after the month of `iso`: monthEnd("2026-11-13", 4) is "2027-03-31". */
export function monthEnd(iso: string, months: number): string {
  const date = toDate(iso);
  return toIso(new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months + 1, 0)));
}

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
