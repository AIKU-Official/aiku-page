import "server-only";

import { AccessRepository } from "@/lib/access/repository";
import { mapPersonMember, onRoster } from "@/lib/members/mappers";
import { PERSON_MEMBER_SELECT } from "@/lib/members/positions";
import { allRows } from "@/lib/supabase/all-rows";
import { Repository } from "@/lib/supabase/repository";

import { PROGRAMS, type ProgramSlug } from "./programs";
import { presentersWrite } from "./session-page";
import { currentRun } from "./timeline";
import type { ProgramRun, ProgramSession, ProgramTrack } from "./types";

const SESSION_SELECT =
  `id, number, title, note, held_on, ends_on, session_kinds(members_write), program_runs!inner(seasons(name, sort_order), program_run_tracks(sort_order, tags(id, name, abbreviation))), session_talks(id, title, keywords, sort_order, tags(id, name, abbreviation), session_talk_speakers(name, sort_order, member_id, ${PERSON_MEMBER_SELECT}), session_talk_files(id, path, name, bytes, sort_order))` as const;

const bySort = <T extends { sort_order: number }>(list: T[]) =>
  [...list].sort((a, b) => a.sort_order - b.sort_order);

const trackOf = (tag: { id: string; name: string; abbreviation: string | null }): ProgramTrack => ({
  id: tag.id,
  label: tag.abbreviation ?? tag.name,
  name: tag.name,
});

/** The programs' sessions with their talks. */
export class SessionRepository extends Repository {
  /** Every session of a program, newest first, as `viewer` sees them (their own talks marked). */
  async ofProgram(slug: ProgramSlug, viewer: string): Promise<ProgramSession[]> {
    return this.read(slug, viewer);
  }

  /** One session of a program, as `viewer` sees it, or null when the program has none with this id. */
  async find(slug: ProgramSlug, id: string, viewer: string): Promise<ProgramSession | null> {
    return (await this.read(slug, viewer, id))[0] ?? null;
  }

  /** Each program's run that its page opens on. */
  async currentRuns(
    programs: readonly ProgramSlug[],
    today: string,
  ): Promise<Partial<Record<ProgramSlug, ProgramRun>>> {
    const rows = await allRows((from, to) =>
      this.db
        .from("activity_sessions")
        .select("kind, held_on, ends_on, number, program_runs!inner(seasons(name))")
        .in(
          "kind",
          programs.map((slug) => PROGRAMS[slug].kind),
        )
        .order("held_on")
        .order("id")
        .range(from, to),
    );
    return Object.fromEntries(
      programs.map((slug) => [
        slug,
        currentRun(
          rows
            .filter((row) => row.kind === PROGRAMS[slug].kind)
            .map((row) => ({
              date: row.held_on,
              until: row.ends_on,
              number: row.number,
              season: row.program_runs.seasons.name,
            })),
          today,
        ),
      ]),
    );
  }

  private async read(slug: ProgramSlug, viewer: string, id?: string): Promise<ProgramSession[]> {
    const [rows, roots] = await Promise.all([
      allRows((from, to) => {
        const query = this.db
          .from("activity_sessions")
          .select(SESSION_SELECT)
          .eq("kind", PROGRAMS[slug].kind);
        return (id ? query.eq("id", id) : query)
          .order("held_on", { ascending: false })
          .order("number", { ascending: false })
          .order("id")
          .range(from, to);
      }),
      new AccessRepository(this.db).roots(),
    ]);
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
            member: mapPersonMember(speaker.members, roots),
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
}
