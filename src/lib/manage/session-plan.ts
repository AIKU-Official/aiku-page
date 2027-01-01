import type { Step } from "@/lib/ops/steps";
import { PERIODS, WEEKDAYS } from "@/lib/studio/meetings";
import { addDays, formatMonthDay } from "@/lib/time/days";
import { weekdayOf } from "@/lib/time/month";

import type { PlannedProgram, Transition } from "./transition";

/** The days of each program's sessions, by its kind, as the editor of the plan holds them. */
export type PlannedDays = Record<string, readonly string[]>;

/** On which weekdays it meets: "화", or where the break and the term differ "방학 목, 학기 화". */
export function weekdaysSaid({ weekdays }: PlannedProgram): string {
  const said = PERIODS.map(({ period, label }) => ({
    label,
    days: WEEKDAYS.filter(({ code }) => weekdays[period].includes(code))
      .map((weekday) => weekday.label)
      .join("·"),
  })).filter(({ days }) => days);
  return said.length === PERIODS.length && new Set(said.map(({ days }) => days)).size === 1
    ? said[0].days
    : said.map(({ label, days }) => `${label} ${days}`).join(", ");
}

/** Whether a day is one of the program's weekdays, in the break or in the term after it. */
const meetsOn = ({ weekdays }: PlannedProgram, day: string, breakEnds: string) =>
  weekdays[day <= breakEnds ? "vacation" : "term"].includes(
    WEEKDAYS[(weekdayOf(day) + 6) % 7].code,
  );

/**
 * So many sessions on its weekdays from a day on: fewer where the half-year ends first. A
 * holiday or an exam on one of them is passed over, and the count made up after it.
 */
export function placed(
  transition: Pick<Transition, "season_ends_on" | "days_off">,
  program: PlannedProgram,
  from: string,
  count: number,
): { dates: string[]; passed: string[] } {
  const dates = program.draft.filter((day) => day >= from).slice(0, count);
  const last = dates.at(-1);
  return {
    dates,
    passed: last
      ? [...daysOffOf(transition).keys()].filter(
          (day) => from <= day && day < last && meetsOn(program, day, transition.season_ends_on),
        )
      : [],
  };
}

/** From the first day to the last: "1월 14일 – 2월 25일". */
export function spanSaid(dates: readonly string[]): string {
  const sorted = [...dates].sort();
  return [...new Set([sorted[0], sorted.at(-1)!])].map(formatMonthDay).join(" – ");
}

/**
 * The counts an editor opens with: how many sessions there are, or before any are placed how
 * many the generation before had in its half-year. Empty for a program that it had not.
 */
export const openingCounts = (programs: readonly PlannedProgram[]): Record<string, string> =>
  Object.fromEntries(
    programs.map(({ kind, dates, previous_count }) => [
      kind,
      String(dates.length || previous_count || ""),
    ]),
  );

/** A day put in, or taken out. */
export const withDay = (dates: readonly string[], day: string, on: boolean) =>
  on ? [...new Set([...dates, day])].sort() : dates.filter((one) => one !== day);

/** Each day the draft leaves out, with its name. */
export function daysOffOf({ days_off }: Pick<Transition, "days_off">) {
  const names = new Map<string, string>();
  for (const { title, from, to } of days_off)
    for (let day = from; day <= to; day = addDays(day, 1)) names.set(day, title);
  return names;
}

/** Saving the days: one step for each program whose plan changes. */
export const sessionSteps = (programs: readonly PlannedProgram[], chosen: PlannedDays): Step[] =>
  programs
    .filter(({ kind, dates }) => {
      const now = [...(chosen[kind] ?? dates)].sort();
      return now.join() !== [...dates].sort().join();
    })
    .map(({ kind }) => ({
      name: "transition.sessions_set",
      args: { kind, dates: [...chosen[kind]].sort() },
    }));
