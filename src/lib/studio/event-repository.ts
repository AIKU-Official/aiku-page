import "server-only";

import type { SessionKind } from "@/lib/activity/calendar";
import { Repository } from "@/lib/supabase/repository";

import { dashboardPrograms, PROGRAM_SLUGS, PROGRAMS } from "./programs";
import type { StudioEvent } from "./types";

/** AIKU's calendar (calendar_entries): its sessions and events, and the AIKUTHONs. */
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
    const entries = this.rows(
      await this.db
        .from("calendar_entries")
        .select("id, source, kind, kind_label, program, title, note, starts_on, ends_on, season")
        // Everything that starts, or is still running, from the first day on.
        .or(`starts_on.gte.${from},ends_on.gte.${from}`)
        .lte("starts_on", until),
    );
    return entries
      .filter(({ kind }) => !hidden.has(kind!))
      .map((entry) => ({
        // An AIKUTHON has two entries: its days, and those applications are taken.
        id: entry.source === "application" ? `${entry.id}-apply` : entry.id!,
        session: entry.source === "session",
        date: entry.starts_on!,
        until: entry.ends_on,
        title: entry.title!,
        note: entry.note,
        kind: entry.kind as SessionKind,
        kindLabel: entry.kind_label!,
        program: entry.program,
        season: entry.season!,
      }))
      .sort(
        (a, b) =>
          a.date.localeCompare(b.date) || a.title.localeCompare(b.title, "ko", { numeric: true }),
      );
  }

  /** The day of the last numbered session in the calendar; null while there is none. */
  async lastSessionDay(): Promise<string | null> {
    const last = this.rows(
      await this.db
        .from("calendar_entries")
        .select("starts_on")
        .not("number", "is", null)
        .order("starts_on", { ascending: false })
        .limit(1),
    );
    return last[0]?.starts_on ?? null;
  }
}
