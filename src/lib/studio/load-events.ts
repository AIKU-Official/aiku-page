import "server-only";

import { unwrap } from "@/lib/actions/admin-action";
import type { SessionKind } from "@/lib/activity/calendar";
import { dashboardPrograms, PROGRAM_SLUGS, PROGRAMS } from "@/lib/studio/programs";
import type { createAdminClient } from "@/lib/supabase/admin-client";

export type StudioEvent = {
  /** The row it comes from (a session or an AIKUTHON). */
  id: string;
  /** An entry of the calendar itself (activity_sessions), not an AIKUTHON's own row. */
  session: boolean;
  /** ISO date. */
  date: string;
  /** Last day, for an entry over several days; null for one day. */
  until: string | null;
  /** "12회" for a numbered program session (the database keeps that form), else its name. */
  title: string;
  /** A remark on the session ("뒤풀이"), or null. */
  note: string | null;
  kind: SessionKind;
  /** The kind's name: "Seminar", "OT", "JUNIORTHON". */
  kindLabel: string;
  /** The program the kind belongs to (activity_programs.code), or null for the university's dates and notices. */
  program: string | null;
  /**
   * The season it belongs to: a program session's run season ("26-2" for a
   * July Seminar), else the season of its date. For links to its season.
   */
  season: string;
};

/** What kind of session each kind of contest (aikuthons.kind) is. */
const AIKUTHON_KINDS: Record<string, SessionKind> = {
  edition: "aikuthon",
  juniorthon: "juniorthon",
  joint: "jointcontest",
};

/**
 * Everything on a member's calendar between two days, in date order: what the
 * Dashboard's timeline shows and what their calendar app is given. A junior or
 * a senior does not have the other grade's Momentum.
 */
export async function loadStudioEvents(
  db: ReturnType<typeof createAdminClient>,
  grade: string,
  from: string,
  until: string,
): Promise<StudioEvent[]> {
  const programs = dashboardPrograms(grade);
  const hidden = new Set<string>(
    PROGRAM_SLUGS.filter((slug) => !programs.includes(slug)).map((slug) => PROGRAMS[slug].kind),
  );
  const [sessionRows, aikuthonRows, kindRows] = await Promise.all([
    // Everything that starts, or is still running, from the first day on.
    db
      .from("activity_sessions")
      .select(
        "id, title, note, kind, held_on, ends_on, seasons(name), session_kinds(label, program), program_runs(seasons(name))",
      )
      .or(`held_on.gte.${from},ends_on.gte.${from}`)
      .lte("held_on", until),
    db
      .from("aikuthons")
      .select("id, kind, name, starts_on, ends_on, seasons(name)")
      .or(`starts_on.gte.${from},ends_on.gte.${from}`)
      .lte("starts_on", until),
    db.from("session_kinds").select("code, label").eq("program", "aikuthon"),
  ]);
  // After-parties belong to the Seminar before them; they are not their own event.
  const sessions = (unwrap(sessionRows) ?? []).filter(
    (row) => row.kind !== "afterparty" && !hidden.has(row.kind),
  );
  const names = new Map((unwrap(kindRows) ?? []).map((row) => [row.code, row.label]));
  return [
    ...sessions.map((row) => ({
      id: row.id,
      session: true,
      date: row.held_on,
      until: row.ends_on,
      title: row.title,
      note: row.note,
      kind: row.kind as SessionKind,
      kindLabel: row.session_kinds.label,
      program: row.session_kinds.program,
      season: row.program_runs?.seasons.name ?? row.seasons.name,
    })),
    // An AIKUTHON that attendance was taken for is already a session that day.
    ...(unwrap(aikuthonRows) ?? [])
      .filter(
        (row) =>
          !sessions.some(
            (s) => s.session_kinds.program === "aikuthon" && s.held_on === row.starts_on,
          ),
      )
      .map((row) => {
        const kind = AIKUTHON_KINDS[row.kind] ?? "aikuthon";
        return {
          id: row.id,
          session: false,
          date: row.starts_on,
          until: row.ends_on && row.ends_on > row.starts_on ? row.ends_on : null,
          title: row.name,
          note: null,
          kind,
          kindLabel: names.get(kind) ?? "AIKUTHON",
          program: "aikuthon",
          season: row.seasons.name,
        };
      }),
  ].sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title, "ko"));
}
