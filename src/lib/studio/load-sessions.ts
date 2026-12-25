import "server-only";

import { unwrap } from "@/lib/actions/admin-action";
import { mapPersonMember, onRoster } from "@/lib/data/mappers";
import { PERSON_MEMBER_SELECT } from "@/lib/members/positions";
import { PROGRAMS, type ProgramSlug } from "@/lib/studio/programs";
import { presentersWrite } from "@/lib/studio/session-page";
import { createAdminClient } from "@/lib/supabase/admin-client";
import type { ProjectPerson } from "@/lib/types";

// A program's sessions with their talks, as the Dashboard shows them. The
// Server Actions that read and change sessions all answer in this shape.

/** A track a program run is held in (Momentum's CV, NLP, RL): its field tag, short label and full name. */
export type ProgramTrack = { id: string; label: string; name: string };

export type ProgramTalk = {
  id: string;
  title: string;
  keywords: string[];
  /** A Momentum talk's track, one of its session's `tracks`; null in a run without tracks. */
  track: ProgramTrack | null;
  speakers: ProjectPerson[];
  /** Its slides and other files, PDFs in Storage, in order. */
  files: { id: string; path: string; name: string; bytes: number | null }[];
  /** The signed-in member gives this talk and may fill it in (see presentersWrite). */
  mine: boolean;
};

export type ProgramSession = {
  id: string;
  date: string;
  until: string | null;
  /** "12회" for a program session (always numbered); a calendar entry's own title otherwise. */
  title: string;
  /** 12 for "12회"; null for an unnumbered session. */
  number: number | null;
  /** A remark on the session ("뒤풀이"), or null. */
  note: string | null;
  /** Its run's season, "26-여름" (a July Seminar is in 26-2). */
  season: string;
  /** That season's place in time; smaller is newer. */
  seasonOrder: number;
  /** Members write its page: presenters add and fill in their own talks (session_kinds.members_write). */
  membersWrite: boolean;
  /**
   * The tracks its run is held in, in their order (program_run_tracks), the
   * same for every session of the run; empty for a run without tracks, whose
   * talks then have none.
   */
  tracks: ProgramTrack[];
  talks: ProgramTalk[];
};

const SESSION_SELECT =
  `id, number, title, note, held_on, ends_on, session_kinds(members_write), program_runs!inner(seasons(name, sort_order), program_run_tracks(sort_order, tags(id, name, abbreviation))), session_talks(id, title, keywords, sort_order, tags(id, name, abbreviation), session_talk_speakers(name, sort_order, member_id, ${PERSON_MEMBER_SELECT}), session_talk_files(id, path, name, bytes, sort_order))` as const;

const bySort = <T extends { sort_order: number }>(list: T[]) =>
  [...list].sort((a, b) => a.sort_order - b.sort_order);

const trackOf = (tag: { id: string; name: string; abbreviation: string | null }): ProgramTrack => ({
  id: tag.id,
  label: tag.abbreviation ?? tag.name,
  name: tag.name,
});

/**
 * A program's sessions with their talks, newest first, as `viewer` sees them
 * (their own talks marked); only the session `id` when given.
 */
export async function loadProgramSessions(
  db: ReturnType<typeof createAdminClient>,
  slug: ProgramSlug,
  viewer: string,
  id?: string,
): Promise<ProgramSession[]> {
  let query = db.from("activity_sessions").select(SESSION_SELECT).eq("kind", PROGRAMS[slug].kind);
  if (id) query = query.eq("id", id);
  const rows = unwrap(await query.order("held_on", { ascending: false })) ?? [];
  return rows.map((row) => {
    const membersWrite = row.session_kinds.members_write;
    return {
      id: row.id,
      date: row.held_on,
      until: row.ends_on,
      title: row.title,
      number: row.number,
      note: row.note,
      season: row.program_runs.seasons.name,
      seasonOrder: row.program_runs.seasons.sort_order,
      membersWrite,
      tracks: bySort(row.program_runs.program_run_tracks).map((track) => trackOf(track.tags)),
      talks: bySort(row.session_talks).map((talk) => ({
        id: talk.id,
        title: talk.title,
        keywords: talk.keywords,
        track: talk.tags ? trackOf(talk.tags) : null,
        speakers: bySort(onRoster(talk.session_talk_speakers)).map((speaker) => ({
          name: speaker.members?.name ?? speaker.name,
          role: "member" as const,
          member: mapPersonMember(speaker.members),
        })),
        files: bySort(talk.session_talk_files).map(({ id, path, name, bytes }) => ({
          id,
          path,
          name,
          bytes,
        })),
        mine:
          presentersWrite({ date: row.held_on, number: row.number, membersWrite }) &&
          talk.session_talk_speakers.some((speaker) => speaker.member_id === viewer),
      })),
    };
  });
}

/**
 * "26-2 Seminar 15회", the name of a program's session for its page title;
 * null when there is no such session. Says nothing but the name and season.
 */
export async function sessionLabel(slug: ProgramSlug, id: string): Promise<string | null> {
  const row = unwrap(
    await createAdminClient()
      .from("activity_sessions")
      .select("title, program_runs(seasons(name))")
      .eq("id", id)
      .eq("kind", PROGRAMS[slug].kind)
      .maybeSingle(),
  );
  if (!row) return null;
  const season = row.program_runs?.seasons.name;
  return [season, PROGRAMS[slug].label, row.title].filter(Boolean).join(" ");
}
