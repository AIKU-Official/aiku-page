"use server";

import { parseInput, runAction } from "@/lib/actions/run-action";
import { ProjectRepository } from "@/lib/projects/repository";
import { ActionError, type ActionResult } from "@/lib/result";
import { seasonName, seasonOn } from "@/lib/seasons/name";
import { SeasonRepository } from "@/lib/seasons/repository";
import { CalendarFeedRepository } from "@/lib/studio/calendar-feed-repository";
import { DashboardMember } from "@/lib/studio/dashboard-member";
import { EventRepository } from "@/lib/studio/event-repository";
import { calendarPath } from "@/lib/studio/ics";
import { dashboardPrograms } from "@/lib/studio/programs";
import { programSchema } from "@/lib/studio/schemas";
import { SessionRepository } from "@/lib/studio/session-repository";
import { halfYearStart } from "@/lib/studio/timeline";
import { TodoRepository } from "@/lib/studio/todo-repository";
import type { ProgramSession, StudioHome, Todo } from "@/lib/studio/types";
import { monthEnd, todayInKorea } from "@/lib/time/days";
import { idSchema } from "@/lib/validation";

const ask = (accessToken: unknown, failed: string) => ({
  by: new DashboardMember(accessToken),
  log: "studio",
  failed: `${failed} 잠시 후 다시 시도해 주세요.`,
});

const NO_SESSION = "존재하지 않는 일정입니다.";
const SESSIONS_FAILED = "일정을 불러오지 못했습니다.";

/**
 * The Studio home for the signed-in member: the current season (the seasons
 * row whose dates hold today), its schedule and programs, and what is coming
 * in the next months.
 */
export async function getStudioHome(accessToken: unknown): Promise<ActionResult<StudioHome>> {
  return runAction(ask(accessToken, "Dashboard를 불러오지 못했습니다."), async (member) => {
    const today = todayInKorea();
    const programs = dashboardPrograms(member.grade);
    const seasons = await new SeasonRepository().all();
    const current = seasons.find(({ startsOn, endsOn }) => startsOn <= today && today <= endsOn);
    const calendar = new EventRepository();
    // Four months ahead, and on to the last session planned.
    const ahead = monthEnd(today, 4);
    const last = monthEnd((await calendar.lastSessionDay()) ?? today, 0);
    const [events, todos, projects, runs] = await Promise.all([
      calendar.between(
        member.grade,
        current ? halfYearStart(seasons, current) : today,
        last > ahead ? last : ahead,
      ),
      new TodoRepository().ofMember(member.id),
      current ? new ProjectRepository().countIn(current.id) : 0,
      new SessionRepository().currentRuns(programs, today),
    ]);
    // A season not stored yet still has a name; it simply has nothing in it.
    const { year, term } = seasonOn(seasons, today);
    return {
      season: seasonName(year, term),
      seasons,
      events,
      programs,
      runs,
      projects,
      todos,
    };
  });
}

/** Every session of one program with its talks, newest first, for its Studio page. */
export async function getProgramSessions(
  accessToken: unknown,
  slug: unknown,
): Promise<ActionResult<ProgramSession[]>> {
  return runAction(ask(accessToken, SESSIONS_FAILED), (member) =>
    new SessionRepository().ofProgram(
      parseInput(programSchema, slug, "존재하지 않는 프로그램입니다."),
      member.id,
    ),
  );
}

/** One session of a program, for its own page. */
export async function getProgramSession(
  accessToken: unknown,
  slug: unknown,
  id: unknown,
): Promise<ActionResult<ProgramSession>> {
  return runAction(ask(accessToken, SESSIONS_FAILED), async (member) => {
    const session = await new SessionRepository().find(
      parseInput(programSchema, slug, NO_SESSION),
      parseInput(idSchema, id, NO_SESSION),
      member.id,
    );
    if (!session) throw new ActionError(NO_SESSION);
    return session;
  });
}

/** What the signed-in member has to do now, read again after they did some of it. */
export async function getMyTodos(accessToken: unknown): Promise<ActionResult<Todo[]>> {
  return runAction(ask(accessToken, "TODO를 불러오지 못했습니다."), (member) =>
    new TodoRepository().ofMember(member.id),
  );
}

/**
 * The path of the signed-in member's own calendar ("/calendar/<key>.ics"),
 * which a calendar app reads without signing in. `renew` gives a new one and
 * ends the old.
 */
export async function getMyCalendar(
  accessToken: unknown,
  renew: unknown = false,
): Promise<ActionResult<string>> {
  return runAction(ask(accessToken, "캘린더 주소를 불러오지 못했습니다."), async (member) => {
    const feeds = new CalendarFeedRepository();
    return calendarPath(await (renew === true ? feeds.renew(member.id) : feeds.keyOf(member.id)));
  });
}
