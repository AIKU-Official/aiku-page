import { addDays, monthEnd, toDate, weekStart } from "./days";

// A month as a calendar lays it out: "2027-01". Pure, safe to import anywhere.

export const monthOf = (iso: string) => iso.slice(0, 7);

/** The month so many after this one, or before it. */
export const addMonths = (month: string, months: number) =>
  monthOf(monthEnd(`${month}-01`, months));

/** "2027년 1월". */
export const monthLabel = (month: string) =>
  `${Number(month.slice(0, 4))}년 ${Number(month.slice(5))}월`;

/** Its days in weeks from Monday; null where a week reaches into the month beside it. */
export function monthWeeks(month: string): (string | null)[][] {
  const last = monthEnd(`${month}-01`, 0);
  const weeks: (string | null)[][] = [];
  for (let monday = weekStart(`${month}-01`); monday <= last; monday = addDays(monday, 7))
    weeks.push(
      Array.from({ length: 7 }, (_, at) => addDays(monday, at)).map((day) =>
        monthOf(day) === month ? day : null,
      ),
    );
  return weeks;
}

/** 0 Sunday to 6 Saturday. */
export const weekdayOf = (iso: string) => toDate(iso).getUTCDay();
