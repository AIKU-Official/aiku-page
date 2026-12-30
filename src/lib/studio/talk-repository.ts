import "server-only";

import { Repository } from "@/lib/supabase/repository";
import { unwrap } from "@/lib/supabase/unwrap";

import { programOfKind, type ProgramSlug } from "./programs";
import type { PageSession } from "./session-page";

/** A session as what its presenters may do is decided from it (PresenterTalks). */
export type TalkSession = PageSession & {
  id: string;
  /** Its program, or null for any other entry of the calendar. */
  program: ProgramSlug | null;
  /** Its run's tracks (Momentum); a talk added here goes in one of them. */
  tracks: string[];
};

/** A talk with who gives it (the members among them) and its files. */
export type StoredTalk = {
  id: string;
  sessionId: string;
  speakers: string[];
  files: { id: string; path: string }[];
};

/**
 * The talks of the programs' sessions as their presenters fill them in. It decides
 * nothing of who may: that is PresenterTalks.
 */
export class TalkRepository extends Repository {
  async session(id: string): Promise<TalkSession | null> {
    const row = unwrap(
      await this.db
        .from("activity_sessions")
        .select(
          "id, kind, held_on, number, session_kinds(members_write), program_runs(program_run_tracks(tag_id))",
        )
        .eq("id", id)
        .maybeSingle(),
    );
    return (
      row && {
        id: row.id,
        program: programOfKind(row.kind),
        date: row.held_on,
        number: row.number,
        membersWrite: row.session_kinds.members_write,
        tracks: (row.program_runs?.program_run_tracks ?? []).map((track) => track.tag_id),
      }
    );
  }

  async find(id: string): Promise<StoredTalk | null> {
    const row = unwrap(
      await this.db
        .from("session_talks")
        .select("id, session_id, session_talk_speakers(member_id), session_talk_files(id, path)")
        .eq("id", id)
        .maybeSingle(),
    );
    return (
      row && {
        id: row.id,
        sessionId: row.session_id,
        speakers: row.session_talk_speakers.flatMap(({ member_id }) => member_id ?? []),
        files: row.session_talk_files,
      }
    );
  }

  /** Whether a member gives a talk in the session. */
  async givenIn(sessionId: string, memberId: string): Promise<boolean> {
    const given = this.rows(
      await this.db
        .from("session_talk_speakers")
        .select("session_talks!inner(session_id)")
        .eq("member_id", memberId)
        .eq("session_talks.session_id", sessionId)
        .limit(1),
    );
    return given.length > 0;
  }

  /** The titles of the talks a member gives, by their session. */
  async titlesBySession(memberId: string): Promise<Map<string, string>> {
    const given = this.rows(
      await this.db
        .from("session_talk_speakers")
        .select("session_talks!inner(session_id, title)")
        .eq("member_id", memberId),
    );
    return new Map(given.map(({ session_talks: talk }) => [talk.session_id, talk.title]));
  }

  /** Adds an empty talk given by one member, after the session's last talk. */
  async add(
    sessionId: string,
    trackId: string | null,
    speaker: { id: string; name: string },
  ): Promise<void> {
    // Two presenters adding at once may both pick the same place, so the second
    // tries the next one.
    for (let attempt = 0; ; attempt++) {
      const [last] = this.rows(
        await this.db
          .from("session_talks")
          .select("sort_order")
          .eq("session_id", sessionId)
          .order("sort_order", { ascending: false })
          .limit(1),
      );
      const added = await this.db
        .from("session_talks")
        .insert({
          session_id: sessionId,
          track_tag_id: trackId,
          sort_order: (last?.sort_order ?? -1) + 1,
        })
        .select("id")
        .single();
      if (added.error?.code === "23505" && attempt < 3) continue;
      const talk = unwrap(added)!;
      const given = await this.db
        .from("session_talk_speakers")
        .insert({ talk_id: talk.id, member_id: speaker.id, name: speaker.name });
      if (given.error) await this.db.from("session_talks").delete().eq("id", talk.id);
      unwrap(given);
      return;
    }
  }

  async update(id: string, change: { title: string; keywords: string[] }): Promise<void> {
    unwrap(await this.db.from("session_talks").update(change).eq("id", id));
  }

  /** Lists a file that is in storage under the talk, after its last one. */
  async addFile(
    talkId: string,
    file: { path: string; name: string; bytes: number },
  ): Promise<void> {
    const [last] = this.rows(
      await this.db
        .from("session_talk_files")
        .select("sort_order")
        .eq("talk_id", talkId)
        .order("sort_order", { ascending: false })
        .limit(1),
    );
    unwrap(
      await this.db
        .from("session_talk_files")
        .insert({ talk_id: talkId, ...file, sort_order: (last?.sort_order ?? -1) + 1 }),
    );
  }

  async removeFile(id: string): Promise<void> {
    unwrap(await this.db.from("session_talk_files").delete().eq("id", id));
  }

  /** Takes every file off a talk. */
  async removeFiles(talkId: string): Promise<void> {
    unwrap(await this.db.from("session_talk_files").delete().eq("talk_id", talkId));
  }
}
