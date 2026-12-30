// What a program's page shows: its sessions, one season at a time, and which of
// them comes next. Pure, safe to import anywhere.

import { newestFirst, parseSeasonName, seasonName } from "@/lib/seasons/name";
import { addDays } from "@/lib/time/days";

import { programHref, PROGRAMS, type ProgramSlug } from "./programs";
import { sessionAnchor } from "./timeline";
import type { ProgramSession } from "./types";

/** Whether the last day of a session, or of any entry of the calendar, is behind `today`. */
export const isOver = (entry: { date: string; until: string | null }, today: string) =>
  (entry.until ?? entry.date) < today;

/** "26-2 Seminar 15회". */
export const sessionName = (slug: ProgramSlug, session: Pick<ProgramSession, "season" | "title">) =>
  `${session.season} ${PROGRAMS[slug].label} ${session.title}`;

/** Where a session is in its program's list: its season's page, at its day. */
export const sessionPlace = (slug: ProgramSlug, session: { season: string; date: string }) =>
  `${programHref(slug, session.season)}#${sessionAnchor(session.date)}`;

export type ProgramSeason = {
  /** The season shown; "" when the program has no sessions and none was asked for. */
  season: string;
  /** The seasons before and after it, where there are any. */
  older: string | undefined;
  newer: string | undefined;
  /** Its sessions, in the order they were given. */
  sessions: ProgramSession[];
  /** The program's next session, whichever season it is in; null when none is planned. */
  next: ProgramSession | null;
  /** The one to turn to: the next, or the program's last when none is planned. */
  target: ProgramSession | null;
};

/**
 * One season of a program's sessions: the one the address asks for (`asked`, in
 * any accepted form of its name), even with nothing in it yet, so that the
 * address and the heading agree; else the one its next session is in.
 */
export function programSeason(
  sessions: ProgramSession[],
  asked: string | null,
  today: string,
): ProgramSeason {
  const next = sessions
    .filter((session) => !isOver(session, today))
    .reduce<ProgramSession | null>((a, b) => (a && a.date <= b.date ? a : b), null);
  const target =
    next ?? sessions.reduce<ProgramSession | null>((a, b) => (a && a.date >= b.date ? a : b), null);

  // Newest first by the seasons table's own order.
  const seasons = [...new Map(sessions.map((s) => [s.season, s.seasonOrder]))]
    .sort((a, b) => a[1] - b[1])
    .map(([name]) => name);
  const parsed = asked ? parseSeasonName(asked) : null;
  const wanted = parsed ? seasonName(parsed.year, parsed.term) : null;
  if (wanted && !seasons.includes(wanted)) {
    seasons.push(wanted);
    seasons.sort((a, b) => newestFirst(parseSeasonName(a)!, parseSeasonName(b)!));
  }

  const season = wanted ?? target?.season ?? "";
  const at = seasons.indexOf(season);
  return {
    season,
    older: seasons[at + 1],
    newer: seasons[at - 1],
    sessions: sessions.filter((session) => session.season === season),
    next,
    target,
  };
}

/** What a new session of a season starts from: the number after its last one, a week later. */
export function sessionToAdd(
  slug: ProgramSlug,
  { season, sessions }: Pick<ProgramSeason, "season" | "sessions">,
) {
  const last = sessions.reduce<ProgramSession | null>(
    (a, b) => (a && (a.number ?? 0) >= (b.number ?? 0) ? a : b),
    null,
  );
  return {
    kind: PROGRAMS[slug].kind,
    label: PROGRAMS[slug].label,
    season,
    number: last?.number ? last.number + 1 : undefined,
    date: last ? addDays(last.date, 7) : undefined,
  };
}
