import { daysBetween } from "@/lib/time/days";

/** Where today stands on the way to a handover. */
export type Countdown = {
  /** The day counted down to: the start of the shared rights, and from then on the handover. */
  to: "shared_rights_day" | "handover_day";
  /** Days left, 0 on the day itself. */
  days: number;
  /** How much of the time between the two days is over, from 0 to 1. */
  passed: number;
};

/** The countdown from the shared rights to the handover; null while the handover has no day. */
export function handoverCountdown(
  { sharedRightsDay, handoverDay }: { sharedRightsDay: string | null; handoverDay: string | null },
  today: string,
): Countdown | null {
  if (!handoverDay) return null;
  const left = Math.max(daysBetween(today, handoverDay), 0);
  if (!sharedRightsDay) return { to: "handover_day", days: left, passed: 0 };
  if (today < sharedRightsDay)
    return { to: "shared_rights_day", days: daysBetween(today, sharedRightsDay), passed: 0 };
  const whole = daysBetween(sharedRightsDay, handoverDay);
  return { to: "handover_day", days: left, passed: whole > 0 ? 1 - left / whole : 1 };
}
