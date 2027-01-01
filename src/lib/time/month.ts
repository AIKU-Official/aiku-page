import { addDays, monthEnd, toDate, weekStart } from "./days";

// A month as a calendar lays it out: "2027-01". Pure, safe to import anywhere.

export const monthOf = (iso: string) => iso.slice(0, 7);

/** The month so many after this one, or before it. */
export const addMonths = (month: string, months: number) =>
  monthOf(monthEnd(`${month}-01`, months));

/** "2027년 1월". */
export const monthLabel = (month: string) =>
  `${Number(month.slice(0, 4))}년 ${Number(month.slice(5))}월`;

/**
 * The days its calendar shows, from the Monday of its first week: always six weeks, so that
 * every month is as tall, with days of the months beside it at both ends.
 */
export function monthDays(month: string): string[] {
  const first = weekStart(`${month}-01`);
  return Array.from({ length: 42 }, (_, at) => addDays(first, at));
}

/** 0 Sunday to 6 Saturday. */
export const weekdayOf = (iso: string) => toDate(iso).getUTCDay();
