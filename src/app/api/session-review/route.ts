import { unwrap } from "@/lib/actions/admin-action";
import { signedInStudioMember } from "@/lib/members/signed-in";
import { reviewsOpen } from "@/lib/studio/session-page";
import { todayInKorea } from "@/lib/studio/timeline";
import { createAdminClient } from "@/lib/supabase/admin-client";
import { reviewSaveSchema } from "@/lib/validators";

/**
 * Saves the signed-in member's review of a talk, every few seconds while they
 * write (useReviewAutosave). A route rather than a Server Action: the page
 * sends the last save with `keepalive` as it closes, and saves never wait in
 * line behind the page's other actions.
 *
 * POST {sessionId, talkId, body, revision} with the member's access token as
 * a Bearer token. `talkId` null is the review of the whole session kept from
 * Notion, which can be edited but is not started here; a presenter does not
 * review their own talk. `revision` is the saved revision the text was
 * written on (0 before the first save). Answers 200 {revision, savedAt}; 409
 * {current} when a newer save came from another tab or device, which then is
 * not overwritten; 401, 403 or 400 with a message otherwise. The member comes
 * from the token.
 */
export async function POST(request: Request) {
  const parsed = reviewSaveSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return reply(400, { message: parsed.error.issues[0]?.message ?? "요청이 올바르지 않습니다." });
  }
  const { sessionId, talkId, body, revision } = parsed.data;

  try {
    const db = createAdminClient();
    const token = request.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
    const member = token ? await signedInStudioMember(db, token) : null;
    if (!member) return reply(401, { message: "로그인이 필요합니다." });

    const session = unwrap(
      await db
        .from("activity_sessions")
        .select("held_on, number, session_kinds(members_write)")
        .eq("id", sessionId)
        .maybeSingle(),
    );
    if (
      !session ||
      !reviewsOpen(
        {
          date: session.held_on,
          number: session.number,
          membersWrite: session.session_kinds.members_write,
        },
        todayInKorea(),
      )
    ) {
      return reply(403, { message: "이 일정에는 아직 리뷰를 쓸 수 없습니다." });
    }

    if (talkId) {
      const talk = unwrap(
        await db
          .from("session_talks")
          .select("session_id, session_talk_speakers(member_id)")
          .eq("id", talkId)
          .maybeSingle(),
      );
      if (talk?.session_id !== sessionId) return reply(400, { message: "없는 발표입니다." });
      if (talk.session_talk_speakers.some((speaker) => speaker.member_id === member.id)) {
        return reply(403, { message: "내 발표에는 리뷰를 쓰지 않습니다." });
      }
    } else if (revision === 0) {
      return reply(403, { message: "리뷰는 발표마다 써 주세요." });
    }

    const mine = { session_id: sessionId, talk_id: talkId, member_id: member.id };
    // This member's row: of the talk, or of the whole session (no talk, which `eq` cannot match).
    const scoped = <Q extends ReviewFilter<Q>>(query: Q) =>
      (talkId ? query.eq("talk_id", talkId) : query.is("talk_id", null))
        .eq("session_id", sessionId)
        .eq("member_id", member.id);

    if (revision === 0) {
      // The first save. A unique violation means another tab saved first.
      const { data, error } = await db
        .from("session_reviews")
        .insert({ ...mine, name: member.name, body })
        .select("revision, updated_at")
        .single();
      if (!error) return reply(200, { revision: data.revision, savedAt: data.updated_at });
      if (error.code !== "23505") unwrap({ data, error });
    } else {
      // Only over the revision it was written on.
      const saved = unwrap(
        await scoped(
          db
            .from("session_reviews")
            .update({ body, revision: revision + 1 })
            .eq("revision", revision),
        ).select("revision, updated_at"),
      );
      if (saved?.[0])
        return reply(200, { revision: saved[0].revision, savedAt: saved[0].updated_at });
    }

    const current = unwrap(
      await scoped(db.from("session_reviews").select("body, revision, updated_at")).maybeSingle(),
    );
    if (!current) {
      // Removed meanwhile (an admin): this text starts it again.
      const fresh = unwrap(
        await db
          .from("session_reviews")
          .insert({ ...mine, name: member.name, body })
          .select("revision, updated_at")
          .single(),
      );
      return reply(200, { revision: fresh!.revision, savedAt: fresh!.updated_at });
    }
    return reply(409, {
      current: { body: current.body, revision: current.revision, savedAt: current.updated_at },
    });
  } catch (error) {
    console.error("[session review]", error);
    return reply(500, { message: "리뷰를 저장하지 못했습니다." });
  }
}

/** The filters `scoped` needs, on any query of session_reviews. */
type ReviewFilter<Q> = {
  eq(column: "talk_id" | "session_id" | "member_id", value: string): Q;
  is(column: "talk_id", value: null): Q;
};

const reply = (status: number, body: object) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
