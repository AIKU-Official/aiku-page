import "server-only";

import { type SessionKind, standsAlone } from "@/lib/activity/calendar";
import { AIKUTHON_KINDS, toAikuthonKind } from "@/lib/aikuthons/kinds";
import { Repository } from "@/lib/supabase/repository";

import { dashboardPrograms, PROGRAM_SLUGS, PROGRAMS } from "./programs";
import type { StudioEvent } from "./types";

/** AIKU's calendar: its sessions and events, and the AIKUTHONs. */
export class EventRepository extends Repository {
  /**
   * Everything on a member's calendar between two days, in date order: what the
   * Dashboard's timeline shows and what their calendar app is given. A junior or
   * a senior does not have the other grade's Momentum.
   */
  async between(grade: string, from: string, until: string): Promise<StudioEvent[]> {
    const programs = dashboardPrograms(grade);
    const hidden = new Set<string>(
      PROGRAM_SLUGS.filter((slug) => !programs.includes(slug)).map((slug) => PROGRAMS[slug].kind),
    );
    const [sessionRows, aikuthonRows, kindRows] = await Promise.all([
      // Everything that starts, or is still running, from the first day on.
      this.db
        .from("activity_sessions")
        .select(
          "id, title, note, kind, held_on, ends_on, seasons(name), session_kinds(label, program), program_runs(seasons(name))",
        )
        .or(`held_on.gte.${from},ends_on.gte.${from}`)
        .lte("held_on", until),
      this.db
        .from("aikuthons")
        .select(
          "id, kind, name, starts_on, ends_on, apply_start_day, apply_close_day, seasons(name)",
        )
        .or(`starts_on.gte.${from},ends_on.gte.${from}`)
        .or(`starts_on.lte.${until},apply_start_day.lte.${until}`),
      this.db.from("session_kinds").select("code, label").or("program.eq.aikuthon,code.eq.notice"),
    ]);
    const sessions = this.rows(sessionRows).filter(
      (row) => standsAlone(row.kind) && !hidden.has(row.kind),
    );
    const contests = this.rows(aikuthonRows);
    const names = new Map(this.rows(kindRows).map((row) => [row.code, row.label]));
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
      // The days applications to one are taken: a notice, which leads to its card.
      ...contests.flatMap((row) =>
        row.apply_start_day &&
        row.apply_close_day &&
        row.apply_start_day <= until &&
        row.apply_close_day >= from
          ? [
              {
                id: `${row.id}-apply`,
                session: false,
                date: row.apply_start_day,
                until: row.apply_close_day > row.apply_start_day ? row.apply_close_day : null,
                title: `${row.name} 참가 신청`,
                note: null,
                kind: "notice" as const,
                kindLabel: names.get("notice") ?? "공지",
                program: "aikuthon",
                season: row.seasons.name,
              },
            ]
          : [],
      ),
      // An AIKUTHON that attendance was taken for is already a session that day.
      ...contests
        .filter(
          (row) =>
            row.starts_on <= until &&
            !sessions.some(
              (s) => s.session_kinds.program === "aikuthon" && s.held_on === row.starts_on,
            ),
        )
        .map((row) => {
          const { session: kind, label } = AIKUTHON_KINDS[toAikuthonKind(row.kind)];
          return {
            id: row.id,
            session: false,
            date: row.starts_on,
            until: row.ends_on && row.ends_on > row.starts_on ? row.ends_on : null,
            title: row.name,
            note: null,
            kind,
            kindLabel: names.get(kind) ?? label,
            program: "aikuthon",
            season: row.seasons.name,
          };
        }),
    ].sort(
      (a, b) =>
        a.date.localeCompare(b.date) || a.title.localeCompare(b.title, "ko", { numeric: true }),
    );
  }
}
