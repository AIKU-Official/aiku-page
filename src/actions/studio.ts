"use server";

import { unwrap } from "@/lib/actions/admin-action";
import type { ActionResult } from "@/lib/actions/result";
import type { SessionKind } from "@/lib/activity/calendar";
import { signedInStudioMember } from "@/lib/members/signed-in";
import { pointsPeriod, seasonName, seasonOfDate, type SeasonTerm } from "@/lib/seasons/name";
import { createAdminClient } from "@/lib/supabase/admin-client";
import { dashboardPrograms, isProgram, PROGRAMS, type ProgramSlug } from "@/lib/studio/programs";
import { loadStudioEvents, type StudioEvent } from "@/lib/studio/load-events";
import { loadTodos, type Todo } from "@/lib/studio/todos";
import { loadProgramSessions, type ProgramSession } from "@/lib/studio/load-sessions";
import { calendarPath } from "@/lib/studio/ics";
import { idSchema } from "@/lib/validators";
import { monthEnd, todayInKorea } from "@/lib/studio/timeline";
import { allRows } from "@/lib/supabase/all-rows";

export type StudioHome = {
  /** The season today falls in, "26-2". */
  season: string;
  /** From the start of the current season to the months the calendar reaches, in date order. */
  events: StudioEvent[];
  /** The programs this member's Dashboard shows (a junior or a senior sees only their own Momentum). */
  programs: ProgramSlug[];
  /**
   * Each of those programs in its newest season with sessions, the one its page
   * opens on (Momentum runs in the breaks, so not always today's season).
   */
  runs: Partial<Record<ProgramSlug, ProgramRun>>;
  /** Projects of the current season. */
  projects: number;
  /** What the member has to do now, most pressing first. */
  todos: Todo[];
};

/** A program's newest run: its season (null when it has none yet), sessions and the next one's date. */
export type ProgramRun = { season: string | null; sessions: number; next: string | null };

const NOT_ALLOWED = "AIKU Dashboard는 주니어, 시니어, 활동 OB만 볼 수 있습니다.";

/**
 * The Studio home for the signed-in member: the current season (the seasons
 * row whose dates hold today), its schedule and programs, and what is coming
 * in the next months. Only for members who may use Studio (주니어, 시니어,
 * 활동 OB); the member comes from the access token, never from the request.
 */
export async function getStudioHome(accessToken: unknown): Promise<ActionResult<StudioHome>> {
  try {
    const db = createAdminClient();
    const member = await signedInStudioMember(db, String(accessToken ?? ""));
    if (!member) return { ok: false, message: NOT_ALLOWED };
    const programs = dashboardPrograms(member.grade);

    const today = todayInKorea();
    const current = unwrap(
      await db
        .from("seasons")
        .select("id, name, year, term, starts_on")
        .lte("starts_on", today)
        .gte("ends_on", today)
        .maybeSingle(),
    );
    // A season not stored yet still has a name; it simply has nothing in it.
    const now = seasonOfDate(today);
    const season = current?.name ?? seasonName(now.year, now.term);
    // From the start of the current half-year (winter with 1, summer with 2):
    // a program run of this season may begin in the break before it, as the
    // 26-2 Seminar begins in July.
    const half = current
      ? (unwrap(
          await db
            .from("seasons")
            .select("starts_on")
            .in("name", [...pointsPeriod(current.year, current.term as SeasonTerm).seasons])
            .order("starts_on")
            .limit(1),
        ) ?? [])
      : [];
    const from = half[0]?.starts_on ?? current?.starts_on ?? today;
    const until = monthEnd(today, 4);

    const [events, todos, projectCount, allRuns] = await Promise.all([
      loadStudioEvents(db, member.grade, from, until),
      loadTodos(db, member.id),
      current
        ? db
            .from("projects")
            .select("id", { count: "exact", head: true })
            .eq("season_id", current.id)
        : Promise.resolve({ count: 0 }),
      // Every session of the member's programs with its run's season, for each
      // program's newest season (smaller sort_order is newer, as on its page).
      allRows((first, last) =>
        db
          .from("activity_sessions")
          .select("kind, held_on, program_runs!inner(seasons(name, sort_order))")
          .in(
            "kind",
            programs.map((slug) => PROGRAMS[slug].kind),
          )
          .order("held_on")
          .order("id")
          .range(first, last),
      ),
    ]);
    const runOf = (kind: SessionKind): ProgramRun => {
      const rows = allRuns.filter((row) => row.kind === kind);
      const newest = rows.reduce<(typeof rows)[number]["program_runs"]["seasons"] | null>(
        (best, row) =>
          !best || row.program_runs.seasons.sort_order < best.sort_order
            ? row.program_runs.seasons
            : best,
        null,
      );
      const inRun = rows.filter((row) => row.program_runs.seasons.name === newest?.name);
      const upcoming = inRun.map((row) => row.held_on).filter((day) => day >= today);
      return {
        season: newest?.name ?? null,
        sessions: inRun.length,
        next: upcoming.length ? upcoming.reduce((a, b) => (a < b ? a : b)) : null,
      };
    };
    return {
      ok: true,
      message: "",
      data: {
        season,
        events,
        programs,
        runs: Object.fromEntries(programs.map((slug) => [slug, runOf(PROGRAMS[slug].kind)])),
        projects: projectCount.count ?? 0,
        todos,
      },
    };
  } catch (error) {
    console.error("[studio]", error);
    return { ok: false, message: "Dashboard를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요." };
  }
}

/** Every session of one program with its talks, newest first, for its Studio page. Studio members only. */
export async function getProgramSessions(
  accessToken: unknown,
  slug: unknown,
): Promise<ActionResult<ProgramSession[]>> {
  try {
    if (typeof slug !== "string" || !isProgram(slug))
      return { ok: false, message: "존재하지 않는 프로그램입니다." };
    const db = createAdminClient();
    const member = await signedInStudioMember(db, String(accessToken ?? ""));
    if (!member) return { ok: false, message: NOT_ALLOWED };
    return { ok: true, message: "", data: await loadProgramSessions(db, slug, member.id) };
  } catch (error) {
    console.error("[studio program]", error);
    return { ok: false, message: "일정을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요." };
  }
}

/** One session of a program, for its own page. Studio members only. */
export async function getProgramSession(
  accessToken: unknown,
  slug: unknown,
  id: unknown,
): Promise<ActionResult<ProgramSession>> {
  try {
    const parsed = idSchema.safeParse(id);
    if (typeof slug !== "string" || !isProgram(slug) || !parsed.success)
      return { ok: false, message: "존재하지 않는 일정입니다." };
    const db = createAdminClient();
    const member = await signedInStudioMember(db, String(accessToken ?? ""));
    if (!member) return { ok: false, message: NOT_ALLOWED };
    const [session] = await loadProgramSessions(db, slug, member.id, parsed.data);
    return session
      ? { ok: true, message: "", data: session }
      : { ok: false, message: "존재하지 않는 일정입니다." };
  } catch (error) {
    console.error("[studio session]", error);
    return { ok: false, message: "일정을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요." };
  }
}

/** What the signed-in member has to do now, read again after they did some of it. */
export async function getMyTodos(accessToken: unknown): Promise<ActionResult<Todo[]>> {
  try {
    const db = createAdminClient();
    const member = await signedInStudioMember(db, String(accessToken ?? ""));
    if (!member) return { ok: false, message: NOT_ALLOWED };
    return { ok: true, message: "", data: await loadTodos(db, member.id) };
  } catch (error) {
    console.error("[studio todo]", error);
    return { ok: false, message: "TODO를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요." };
  }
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
  try {
    const db = createAdminClient();
    const member = await signedInStudioMember(db, String(accessToken ?? ""));
    if (!member) return { ok: false, message: NOT_ALLOWED };
    const key = unwrap(
      await db.rpc(renew === true ? "calendar_feed_renew" : "calendar_feed_key", {
        p_member: member.id,
      }),
    );
    if (!key) throw new Error("no calendar key");
    return { ok: true, message: "", data: calendarPath(key) };
  } catch (error) {
    console.error("[studio calendar]", error);
    return { ok: false, message: "캘린더 주소를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요." };
  }
}
