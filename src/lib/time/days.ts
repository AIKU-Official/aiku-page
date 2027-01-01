// Days as the site writes them: ISO dates (YYYY-MM-DD) in Korea. Pure, safe to import anywhere.

/** A day, in milliseconds. */
export const DAY_MS = 86_400_000;

/** The moment a Korean day begins (00:00 in Seoul), in milliseconds. */
export const koreanMidnight = (iso: string) => Date.parse(`${iso}T00:00:00+09:00`);

/** Days from one date to another (YYYY-MM-DD): 0 on the same day, negative when `to` is earlier. */
export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);

export const toDate = (iso: string) => new Date(`${iso}T00:00:00Z`);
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

/** Today in Korea as "2026-11-13", the same on every device; or the Korean date at `now`. */
export const todayInKorea = (now: number | Date = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(now);

/** Whole days from today to `day`, counted by Korean dates: 0 on the day itself, negative after it. */
export const daysUntil = (day: string, now: number) => daysBetween(todayInKorea(now), day);

/** How near a day is: "지난 일정", "오늘", "6일 남음". `until` is the last day of an entry over several. */
export function dayDistance(date: string, today: string, until: string | null = null): string {
  if ((until ?? date) < today) return "지난 일정";
  if (date <= today) return "오늘";
  return `${daysBetween(today, date)}일 남음`;
}

/** The last day of the month `months` after the month of `iso`: monthEnd("2026-11-13", 4) is "2027-03-31". */
export function monthEnd(iso: string, months: number): string {
  const date = toDate(iso);
  return toIso(new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months + 1, 0)));
}

/** By `getUTCDay`: 0 is Sunday. */
export const WEEKDAY_NAMES = ["일", "월", "화", "수", "목", "금", "토"];

/** "7월 30일". */
export function formatMonthDay(iso: string): string {
  const date = toDate(iso);
  return `${date.getUTCMonth() + 1}월 ${date.getUTCDate()}일`;
}

/** "7월 30일 (목)". */
export const formatDay = (iso: string) =>
  `${formatMonthDay(iso)} (${WEEKDAY_NAMES[toDate(iso).getUTCDay()]})`;
