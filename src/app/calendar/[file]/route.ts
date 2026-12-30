import { AccessRepository } from "@/lib/access/repository";
import { isInsider } from "@/lib/access/rights";
import { AccountRepository } from "@/lib/auth/accounts";
import { siteOrigin } from "@/lib/site";
import { CalendarFeedRepository } from "@/lib/studio/calendar-feed-repository";
import { EventRepository } from "@/lib/studio/event-repository";
import { buildCalendar, calendarEntries } from "@/lib/studio/ics";
import { TalkRepository } from "@/lib/studio/talk-repository";
import { addDays, monthEnd, todayInKorea } from "@/lib/time/days";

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

  const memberId = await new CalendarFeedRepository().memberOf(key);
  if (!memberId) return missing();
  const [level, member] = await Promise.all([
    new AccessRepository().levelOf(memberId),
    new AccountRepository().rosterEntry(memberId),
  ]);
  if (!member || !isInsider(level)) return missing();

  const today = todayInKorea();
  const [events, talks] = await Promise.all([
    // The past year too: an app drops what the calendar no longer lists.
    new EventRepository().between(member.grade, addDays(today, -365), monthEnd(today, 12)),
    new TalkRepository().titlesBySession(memberId),
  ]);
  const entries = calendarEntries(events, { grade: member.grade, talks, origin: siteOrigin });
  return new Response(buildCalendar(entries, new Date()), {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Cache-Control": "private, max-age=900",
      "X-Robots-Tag": "noindex",
    },
  });
}
