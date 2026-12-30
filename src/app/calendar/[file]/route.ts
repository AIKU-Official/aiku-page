import { unwrap } from "@/lib/actions/admin-action";
import { isInsider } from "@/lib/members/access";
import { accessLevel } from "@/lib/members/access-level";
import { siteOrigin } from "@/lib/site";
import { buildCalendar } from "@/lib/studio/ics";
import { loadStudioEvents } from "@/lib/studio/load-events";
import {
  dashboardLabel,
  dashboardPrograms,
  programOfKind,
  PROGRAMS,
  sessionHref,
} from "@/lib/studio/programs";
import { addDays, monthEnd, todayInKorea } from "@/lib/studio/timeline";
import { createAdminClient } from "@/lib/supabase/admin-client";

const FILE = /^([0-9a-f]{64})\.ics$/;

/**
 * GET /calendar/<key>.ics: a member's Dashboard calendar for their calendar app
 * (Google, Apple), their own talks marked. An app cannot sign in, so the key is
 * the permission (access.calendar_feeds); it stops working with a new key, or
 * once the member may no longer use the Dashboard.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const missing = () => new Response("Not found", { status: 404 });
  const key = FILE.exec((await params).file)?.[1];
  if (!key) return missing();

  const db = createAdminClient();
  const memberId = unwrap(await db.rpc("calendar_feed_member", { p_key: key }));
  if (!memberId) return missing();
  const [level, member] = await Promise.all([
    accessLevel(db, memberId),
    db.from("members").select("grade").eq("id", memberId).maybeSingle().then(unwrap),
  ]);
  if (!member || !isInsider(level)) return missing();

  const today = todayInKorea();
  const [events, talkRows] = await Promise.all([
    // The past year too: an app drops what the calendar no longer lists.
    loadStudioEvents(db, member.grade!, addDays(today, -365), monthEnd(today, 12)),
    db
      .from("session_talk_speakers")
      .select("session_talks!inner(session_id, title)")
      .eq("member_id", memberId),
  ]);
  const talks = new Map(
    (unwrap(talkRows) ?? []).map(({ session_talks: talk }) => [talk.session_id, talk.title]),
  );
  const programs = dashboardPrograms(member.grade);

  const calendar = buildCalendar(
    events
      // Calendar apps have public holidays of their own.
      .filter((event) => event.kind !== "holiday")
      .map((event) => {
        const program = programOfKind(event.kind);
        const mine = talks.get(event.id);
        const name = program ? `${dashboardLabel(program, programs)} ${event.title}` : event.title;
        return {
          id: event.id,
          title: mine === undefined ? name : `${name} (내 발표)`,
          date: event.date,
          until: event.until,
          description: [mine && `내 발표: ${mine}`, event.note].filter(Boolean).join("\n"),
          url:
            program && PROGRAMS[program].sessionPage
              ? `${siteOrigin}${sessionHref(program, event.id)}`
              : null,
        };
      }),
    new Date(),
  );
  return new Response(calendar, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Cache-Control": "private, max-age=900",
      "X-Robots-Tag": "noindex",
    },
  });
}
