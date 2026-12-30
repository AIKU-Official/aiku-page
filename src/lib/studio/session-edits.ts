"use client";

import { standsAlone } from "@/lib/activity/calendar";
import { runOp } from "@/lib/ops/client";
import type { ActionResult } from "@/lib/result";

import { PROGRAMS, type ProgramSlug } from "./programs";
import type { ListedTalk } from "./talk-edits";
import type { ProgramSession } from "./types";

// What the Dashboard's editors ask of the operations, in one place: the same
// sessions.*, talks.* and schedule.* the aiku command runs.

/** An entry of the calendar as its editor needs it; a program session has a number. */
export type EditableSession = {
  id: string;
  /** Its kind's code: "seminar", "ot". */
  kind: string;
  title: string;
  number: number | null;
  date: string;
  until: string | null;
  note: string | null;
  /** Its run's season for a program session, else its date's. */
  season: string;
};

/** A session of a program's page, as its editor takes it. */
export const editableSession = (slug: ProgramSlug, session: ProgramSession): EditableSession => ({
  id: session.id,
  kind: PROGRAMS[slug].kind,
  title: session.title,
  number: session.number,
  date: session.date,
  until: session.until,
  note: session.note,
  season: session.season,
});

export type KindRow = {
  code: string;
  label: string;
  program: string | null;
  program_name: string | null;
  /** Its entries are numbered ("12회") rather than named. */
  numbered: boolean;
  has_talks: boolean;
  has_tracks: boolean;
};

let kinds: Promise<KindRow[]> | null = null;

/** Every kind of entry the calendar shows, in the society's order; asked once a tab. */
export const loadKinds = () => {
  kinds ??= runOp<{ kinds: KindRow[] }>("session_kinds.list", {}).then((result) => {
    if (!result.ok) throw new Error(result.message);
    return result.data.kinds.filter((row) => standsAlone(row.code));
  });
  kinds.catch(() => (kinds = null));
  return kinds;
};

export type ScheduleRow = {
  number: number;
  date: string;
  track?: string;
  speakers?: string[];
  guests?: string[];
  note?: string;
};

export type Schedule = {
  season: string;
  tracks: string[];
  rows: ScheduleRow[];
  without_talk: Partial<Record<"junior" | "senior" | "active_ob", string[]>>;
};

export const getSchedule = (kind: string, season: string) =>
  runOp<Schedule>("schedule.get", { kind, season });

/** One talk of a session as it is stored: a page shows only the presenters on the roster. */
export async function readTalk(session: string, id: string): Promise<ActionResult<ListedTalk>> {
  const result = await runOp<{ sessions: { talks: ListedTalk[] }[] }>("talks.list", { session });
  if (!result.ok) return result;
  const talk = result.data.sessions.flatMap(({ talks }) => talks).find((row) => row.id === id);
  return talk ? { ...result, data: talk } : { ok: false, message: "존재하지 않는 발표입니다." };
}

/** A number no run reaches, to ask which run a date is in without meeting one that exists. */
const UNUSED_NUMBER = 9999;

/** The number the next session of a numbered kind takes on a day: one more than its run has. */
export async function nextNumber(kind: string, date: string): Promise<number> {
  const plan = await runOp<{ sessions: { run_season: string }[] }>("sessions.add", {
    kind,
    dates: [date],
    start_number: UNUSED_NUMBER,
    dry_run: true,
  });
  const season = plan.ok ? plan.data.sessions[0]?.run_season : null;
  const schedule = season ? await getSchedule(kind, season) : null;
  // A season not stored yet has no sessions: its first.
  return 1 + Math.max(0, ...(schedule?.ok ? schedule.data.rows.map((row) => row.number) : []));
}
