"use server";

import { randomBytes } from "node:crypto";

import type { z } from "zod";

import { ActionError, unwrap } from "@/lib/actions/admin-action";
import type { ActionResult } from "@/lib/actions/result";
import { signedInStudioMember } from "@/lib/members/signed-in";
import {
  createObjectKey,
  fileExtension,
  isObjectKeyOf,
  MAX_PRESENTATION_BYTES,
  PRESENTATION_EXTENSIONS,
  type SignedUpload,
} from "@/lib/storage/keys";
import { removeObjects, signedUpload } from "@/lib/storage/server";
import { loadProgramSessions, type ProgramSession } from "@/lib/studio/load-sessions";
import { programOfKind, type ProgramSlug } from "@/lib/studio/programs";
import { presentersWrite, TALK_ADD_DAYS, TALK_LIMITS, talksOpen } from "@/lib/studio/session-page";
import { todayInKorea } from "@/lib/studio/timeline";
import { createAdminClient } from "@/lib/supabase/admin-client";
import {
  addTalkSchema,
  talkFileSchema,
  talkFileTargetSchema,
  talkSchema,
  talkTargetSchema,
  talkUploadSchema,
} from "@/lib/validators";

// A presenter fills in their own talk on a session page, as they did on the
// Notion session pages: they add the talk, give its title and keywords, and
// upload its slides as PDF. A talk, once given, is not deleted here (an admin
// can, on the admin canvas). Only on sessions whose pages members write
// (presentersWrite), only for talks they give, and the member always comes
// from the access token. Session talks appear on no public page, so nothing
// needs rebuilding; each action answers with the session as it now stands.

type Db = ReturnType<typeof createAdminClient>;

const FAILED = "저장하지 못했습니다. 잠시 후 다시 시도하세요.";
const NOT_ALLOWED = "AIKU Dashboard는 주니어, 시니어, 활동 OB만 볼 수 있습니다.";
const NOT_YOURS = "내 발표만 고칠 수 있습니다.";

/** Runs `work` for a signed-in Dashboard member with checked input; errors become messages. */
async function presenterAction<S extends z.ZodType<{ accessToken: string }>, T>(
  schema: S,
  input: unknown,
  work: (db: Db, member: { id: string; name: string }, data: z.output<S>) => Promise<T>,
): Promise<ActionResult<T>> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "요청이 올바르지 않습니다." };
  }
  try {
    const db = createAdminClient();
    const member = await signedInStudioMember(db, parsed.data.accessToken);
    if (!member) return { ok: false, message: NOT_ALLOWED };
    return { ok: true, message: "", data: await work(db, member, parsed.data) };
  } catch (error) {
    if (error instanceof ActionError) return { ok: false, message: error.message };
    console.error("[session talks]", error);
    return { ok: false, message: FAILED };
  }
}

/** The session, when its presenters fill in their own talks; its program for reloading it. */
async function writableSession(db: Db, sessionId: string) {
  const session = unwrap(
    await db
      .from("activity_sessions")
      .select(
        "id, kind, held_on, number, session_kinds(members_write), program_runs(program_run_tracks(tag_id))",
      )
      .eq("id", sessionId)
      .maybeSingle(),
  );
  const slug = session ? programOfKind(session.kind) : null;
  if (
    !session ||
    !slug ||
    !presentersWrite({
      date: session.held_on,
      number: session.number,
      membersWrite: session.session_kinds.members_write,
    })
  ) {
    throw new ActionError("이 일정에는 발표를 직접 추가할 수 없습니다.");
  }
  return {
    id: session.id,
    slug,
    date: session.held_on,
    number: session.number,
    membersWrite: session.session_kinds.members_write,
    /** Its run's tracks (Momentum); a talk added here goes in one of them. */
    tracks: (session.program_runs?.program_run_tracks ?? []).map((track) => track.tag_id),
  };
}

/** A talk the member gives, on a session whose presenters fill in their talks. */
async function myTalk(db: Db, memberId: string, talkId: string) {
  const talk = unwrap(
    await db
      .from("session_talks")
      .select("id, session_id, session_talk_speakers(member_id), session_talk_files(id, path)")
      .eq("id", talkId)
      .maybeSingle(),
  );
  if (!talk || !talk.session_talk_speakers.some((speaker) => speaker.member_id === memberId)) {
    throw new ActionError(NOT_YOURS);
  }
  return { ...talk, session: await writableSession(db, talk.session_id) };
}

async function reload(
  db: Db,
  slug: ProgramSlug,
  memberId: string,
  sessionId: string,
): Promise<ProgramSession> {
  const [session] = await loadProgramSessions(db, slug, memberId, sessionId);
  if (!session) throw new Error(`session ${sessionId} vanished`);
  return session;
}

/**
 * Adds a talk given by the signed-in member to the session, empty, for them to
 * fill in; in a run with tracks, in the track they chose (the database holds
 * every such talk to one of its run's tracks).
 */
export async function addMyTalk(input: unknown): Promise<ActionResult<ProgramSession>> {
  return presenterAction(addTalkSchema, input, async (db, member, { sessionId, trackId }) => {
    const session = await writableSession(db, sessionId);
    if (!talksOpen(session, todayInKorea())) {
      throw new ActionError(`발표는 회차 당일부터 ${TALK_ADD_DAYS}일 뒤까지 추가할 수 있습니다.`);
    }
    const track = session.tracks.length ? trackId : null;
    if (session.tracks.length && (!track || !session.tracks.includes(track))) {
      throw new ActionError("발표할 트랙을 골라 주세요.");
    }
    // After the session's last talk; two presenters adding at once may both
    // pick the same place, so the second tries the next one.
    for (let attempt = 0; ; attempt++) {
      const last = unwrap(
        await db
          .from("session_talks")
          .select("sort_order")
          .eq("session_id", sessionId)
          .order("sort_order", { ascending: false })
          .limit(1),
      );
      const { data: talk, error } = await db
        .from("session_talks")
        .insert({
          session_id: sessionId,
          track_tag_id: track,
          sort_order: (last?.[0]?.sort_order ?? -1) + 1,
        })
        .select("id")
        .single();
      if (error?.code === "23505" && attempt < 3) continue;
      unwrap({ data: talk, error });
      const speaker = await db
        .from("session_talk_speakers")
        .insert({ talk_id: talk!.id, member_id: member.id, name: member.name });
      if (speaker.error) {
        await db.from("session_talks").delete().eq("id", talk!.id);
        unwrap(speaker);
      }
      return reload(db, session.slug, member.id, sessionId);
    }
  });
}

/** Saves the title and keywords of a talk the signed-in member gives. */
export async function saveMyTalk(input: unknown): Promise<ActionResult<ProgramSession>> {
  return presenterAction(talkSchema, input, async (db, member, { talkId, title, keywords }) => {
    const talk = await myTalk(db, member.id, talkId);
    unwrap(await db.from("session_talks").update({ title, keywords }).eq("id", talkId));
    return reload(db, talk.session.slug, member.id, talk.session.id);
  });
}

/** A one-time URL for uploading a PDF of a talk the signed-in member gives, straight to storage. */
export async function requestTalkUpload(input: unknown): Promise<ActionResult<SignedUpload>> {
  return presenterAction(talkUploadSchema, input, async (db, member, { talkId, name, size }) => {
    const talk = await myTalk(db, member.id, talkId);
    if (!(PRESENTATION_EXTENSIONS as readonly string[]).includes(fileExtension(name))) {
      throw new ActionError("발표자료는 PDF로 올려주세요.");
    }
    if (size > MAX_PRESENTATION_BYTES) {
      throw new ActionError(
        `파일이 너무 큽니다. (최대 ${Math.round(MAX_PRESENTATION_BYTES / 1024 / 1024)}MB)`,
      );
    }
    if (talk.session_talk_files.length >= TALK_LIMITS.files) {
      throw new ActionError(`발표자료는 ${TALK_LIMITS.files}개까지 올릴 수 있습니다.`);
    }
    const path = createObjectKey("talks", talkId, name, randomBytes(8).toString("hex"));
    return signedUpload(path, size);
  });
}

/** Lists a PDF just uploaded with requestTalkUpload under the talk. */
export async function addMyTalkFile(input: unknown): Promise<ActionResult<ProgramSession>> {
  return presenterAction(
    talkFileSchema,
    input,
    async (db, member, { talkId, path, name, bytes }) => {
      const talk = await myTalk(db, member.id, talkId);
      if (!isObjectKeyOf(path, "talks", talkId) || fileExtension(path) !== ".pdf") {
        throw new ActionError("발표자료를 다시 올려주세요.");
      }
      if (talk.session_talk_files.length >= TALK_LIMITS.files) {
        await removeObjects([path]);
        throw new ActionError(`발표자료는 ${TALK_LIMITS.files}개까지 올릴 수 있습니다.`);
      }
      const last = unwrap(
        await db
          .from("session_talk_files")
          .select("sort_order")
          .eq("talk_id", talkId)
          .order("sort_order", { ascending: false })
          .limit(1),
      );
      unwrap(
        await db.from("session_talk_files").insert({
          talk_id: talkId,
          path,
          name,
          bytes,
          sort_order: (last?.[0]?.sort_order ?? -1) + 1,
        }),
      );
      return reload(db, talk.session.slug, member.id, talk.session.id);
    },
  );
}

/**
 * Empties a talk the signed-in member gives, to start it again: its slides
 * are deleted and its title and keywords cleared. The talk and its presenter
 * stay.
 */
export async function resetMyTalk(input: unknown): Promise<ActionResult<ProgramSession>> {
  return presenterAction(talkTargetSchema, input, async (db, member, { talkId }) => {
    const talk = await myTalk(db, member.id, talkId);
    unwrap(await db.from("session_talk_files").delete().eq("talk_id", talkId));
    await removeObjects(talk.session_talk_files.map((file) => file.path));
    unwrap(await db.from("session_talks").update({ title: "", keywords: [] }).eq("id", talkId));
    return reload(db, talk.session.slug, member.id, talk.session.id);
  });
}

/** Removes one file of a talk the signed-in member gives. */
export async function removeMyTalkFile(input: unknown): Promise<ActionResult<ProgramSession>> {
  return presenterAction(talkFileTargetSchema, input, async (db, member, { fileId }) => {
    const file = unwrap(
      await db.from("session_talk_files").select("talk_id, path").eq("id", fileId).maybeSingle(),
    );
    if (!file) throw new ActionError("이미 지운 파일입니다.");
    const talk = await myTalk(db, member.id, file.talk_id);
    unwrap(await db.from("session_talk_files").delete().eq("id", fileId));
    await removeObjects([file.path]);
    return reload(db, talk.session.slug, member.id, talk.session.id);
  });
}
