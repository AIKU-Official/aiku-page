// The Dashboard's calendar: which days it runs over, its lanes, and where an
// entry leads. Pure, safe to import anywhere.

import { daysBetween, formatDay, monthEnd, weekStart } from "@/lib/time/days";

import { sessionPlace } from "./program-page";
import {
  dashboardLabel,
  isNetworking,
  NETWORKING_TONE,
  OTHERS_TONE,
  programOfKind,
  PROGRAMS,
  type ProgramSlug,
} from "./programs";
import { type TimelineDay, timelineDays } from "./timeline";
import type { StudioEvent } from "./types";

export type Lane = {
  holds: (event: StudioEvent) => boolean;
  label: string;
  tone: string;
  accent: string;
};

/**
 * One lane per program the member's Dashboard shows, in the order a week runs,
 * then Networking Day, Others for whatever has no lane of its own (AIKUTHON,
 * Conference), and the university's dates and notices. Networking Day and
 * Others are there only when they have an entry.
 */
export function lanesFor(programs: readonly ProgramSlug[], events: StudioEvent[]): Lane[] {
  const programLanes: Lane[] = programs.map((slug) => ({
    holds: (event) => event.kind === PROGRAMS[slug].kind,
    label: dashboardLabel(slug, programs),
    tone: PROGRAMS[slug].tone.chip,
    accent: PROGRAMS[slug].tone.accent,
  }));
  const networking: Lane = {
    holds: isNetworking,
    label: "Networking Day",
    tone: NETWORKING_TONE.chip,
    accent: NETWORKING_TONE.accent,
  };
  const calendarLanes: Lane[] = [
    {
      holds: (event) => event.kind === "academic" || event.kind === "holiday",
      label: "학사일정",
      tone: "bg-danger-soft text-danger border-danger/20",
      accent: "bg-danger/60",
    },
    {
      holds: (event) => event.kind === "notice",
      label: "공지",
      tone: "bg-gray-100 text-gray-800 border-gray-800/20",
      accent: "bg-gray-800/60",
    },
  ];
  const named = [...programLanes, networking, ...calendarLanes];
  const others: Lane = {
    holds: (event) => !named.some((lane) => lane.holds(event)),
    label: "Others",
    tone: OTHERS_TONE.chip,
    accent: OTHERS_TONE.accent,
  };
  return [
    ...programLanes,
    ...[networking, others].filter((lane) => events.some(lane.holds)),
    ...calendarLanes,
  ];
}

/**
 * The days it runs over, in whole weeks: from the week of the first entry (the
 * season's start) to the last entry, and at least to the end of the month four
 * months ahead.
 */
export function calendarDays(events: StudioEvent[], today: string): TimelineDay[] {
  const first = weekStart(events.reduce((min, e) => (e.date < min ? e.date : min), today));
  const last = events.reduce(
    (max, e) => ((e.until ?? e.date) > max ? (e.until ?? e.date) : max),
    monthEnd(today, 4),
  );
  const weeks = Math.floor(daysBetween(first, last) / 7) + 1;
  return timelineDays(first, weeks * 7);
}

/**
 * Which line of its lane each entry stands on, from 0, so that none covers another: the first
 * line that is free on its days. A lane is one line but where entries share a day.
 */
export function stackedLines(events: readonly StudioEvent[]): {
  lineOf: ReadonlyMap<string, number>;
  lines: number;
} {
  const lineOf = new Map<string, number>();
  // The last day taken on each line.
  const taken: string[] = [];
  for (const event of events.toSorted((a, b) => a.date.localeCompare(b.date))) {
    const free = taken.findIndex((day) => day < event.date);
    const line = free < 0 ? taken.length : free;
    taken[line] = event.until ?? event.date;
    lineOf.set(event.id, line);
  }
  return { lineOf, lines: Math.max(1, taken.length) };
}

/** Which of the days a date is, from 0; -1 for one outside them. */
export const dayIndex = (days: TimelineDay[], iso: string) =>
  days.findIndex((day) => day.iso === iso);

/** Every day a public holiday covers. */
export const holidaysOf = (events: StudioEvent[]): ReadonlySet<string> =>
  new Set(
    events
      .filter((event) => event.kind === "holiday")
      .flatMap((event) =>
        timelineDays(event.date, daysBetween(event.date, event.until ?? event.date) + 1).map(
          (day) => day.iso,
        ),
      ),
  );

/** Where an entry leads: its session on the program's page, AIKUTHON's page, or nowhere. */
export function eventHref(event: StudioEvent): string | null {
  const program = programOfKind(event.kind);
  if (program) return sessionPlace(program, event);
  if (event.program === "aikuthon") return "/aikuthon";
  return null;
}

/** "7월 30일 (목)", or "7월 30일 (목) – 8월 1일 (토)" for an entry over several days. */
export const eventDays = (event: Pick<StudioEvent, "date" | "until">) =>
  `${formatDay(event.date)}${event.until ? ` – ${formatDay(event.until)}` : ""}`;
