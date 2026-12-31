"use client";

import { useTimedState } from "@/lib/ui/use-timed-state";

import {
  aikuthonCountdown,
  aikuthonPhase,
  announcedAikuthon,
  type AikuthonNotice,
  type AikuthonPhase,
  nextAnnouncementChange,
} from "./schedule";
import type { Aikuthon } from "./types";

/** "<id>|<phase>|<count>": the contest announced, where it stands and the badge's number; "" when none is. */
const stateAt = (events: Aikuthon[], now: number) => {
  const event = announcedAikuthon(events, now);
  if (!event) return "";
  const phase = aikuthonPhase(event, now);
  return `${event.id}|${phase}|${aikuthonCountdown(event, phase, now) ?? ""}`;
};

/**
 * The contest announced at this moment, where it stands and the number its badge counts,
 * kept in step with the browser's clock; null while none is announced. `notice.events`
 * should keep its identity between renders.
 */
export function useAnnounced(
  notice: AikuthonNotice,
): { event: Aikuthon; phase: Exclude<AikuthonPhase, "none">; count: number | null } | null {
  const state = useTimedState(notice.events, stateAt, nextAnnouncementChange, notice.checkedAt);
  if (!state) return null;
  const [id, phase, count] = state.split("|");
  const event = notice.events.find((candidate) => candidate.id === id);
  if (!event) return null;
  return {
    event,
    phase: phase as Exclude<AikuthonPhase, "none">,
    count: count === "" ? null : Number(count),
  };
}
