import { HANDOVER_DAYS } from "@/lib/recruitment/official-days";
import { daysBetween } from "@/lib/time/days";

/** The days a change of generations goes by, null while not decided. */
export type TransitionDays = Record<keyof typeof HANDOVER_DAYS, string | null>;

/** In the order they come. */
export const TRANSITION_DAYS = Object.keys(HANDOVER_DAYS) as (keyof typeof HANDOVER_DAYS)[];

/** Where today stands on the way from one generation to the next. */
export type Countdown = {
  /** The day counted down to, null when all of them are over. */
  to: keyof typeof HANDOVER_DAYS | null;
  /** Days left, 0 on the day itself. */
  days: number;
  /** How far along the days it is, from 0 at the first to 1 at the last, each as far from the next. */
  passed: number;
};

/** The countdown to the next of the days; null while the handover has no day. */
export function transitionCountdown(days: TransitionDays, today: string): Countdown | null {
  if (!days.handover_day) return null;
  const known = TRANSITION_DAYS.flatMap((code) => {
    const day = days[code];
    return day ? [{ code, day }] : [];
  });
  const at = known.findIndex(({ day }) => today <= day);
  if (at < 0) return { to: null, days: 0, passed: 1 };
  const { code, day } = known[at];
  const left = daysBetween(today, day);
  if (at === 0) return { to: code, days: left, passed: 0 };
  const whole = daysBetween(known[at - 1].day, day);
  const passed = (at - (whole > 0 ? left / whole : 0)) / (known.length - 1);
  return { to: code, days: left, passed };
}
