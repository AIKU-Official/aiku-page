"use server";

import { unwrap } from "@/lib/actions/admin-action";
import type { ActionResult } from "@/lib/actions/result";
import type { SessionKind } from "@/lib/activity/calendar";
import { signedInStudioMember } from "@/lib/members/signed-in";
import { pointsPeriod, seasonName, seasonOfDate, type SeasonTerm } from "@/lib/seasons/name";
import { createAdminClient } from "@/lib/supabase/admin-client";
import { dashboardPrograms, isProgram, PROGRAMS, type ProgramSlug } from "@/lib/studio/programs";
import { loadProgramSessions, type ProgramSession } from "@/lib/studio/load-sessions";
import type { MyReviews } from "@/lib/studio/session-page";
import { idSchema } from "@/lib/validators";
import { monthEnd, todayInKorea } from "@/lib/studio/timeline";

export type StudioEvent = {
  /** ISO date. */
  date: string;
  /** Last day, for an entry over several days; null for one day. */
  until: string | null;
  /** "12회" for a numbered program session (the database keeps that form), else its name. */
  title: string;
  /** A remark on the session ("뒤풀이"), or null. */
  note: string | null;
  kind: SessionKind | "aikuthon";
  /** The kind's name (session_kinds.label). */
  kindLabel: string;
  /**
   * The season it belongs to: a program session's run season ("26-2" for a
   * July Seminar), else the season of its date. For links to its season.
   */
  season: string;
  /** Whether it belongs to the current season's programs. */
  current: boolean;
};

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
    // The other grade's Momentum is left off the calendar too.
    const hidden = new Set<string>(
      (Object.keys(PROGRAMS) as ProgramSlug[])
        .filter((slug) => !programs.includes(slug))
        .map((slug) => PROGRAMS[slug].kind),
    );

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

    const [sessionRows, aikuthonRows, projectCount, runRows] = await Promise.all([
      // Everything from the season's start (or still running then) to the
      // months the calendar reaches.
      db
        .from("activity_sessions")
        .select(
          "title, note, kind, held_on, ends_on, seasons(name), session_kinds(label), program_runs(season_id, seasons(name))",
        )
        .or(`held_on.gte.${from},ends_on.gte.${from}`)
        .lte("held_on", until),
      db
        .from("aikuthons")
        .select("name, starts_on, ends_on, seasons(name)")
        .or(`starts_on.gte.${from},ends_on.gte.${from}`)
        .lte("starts_on", until),
      current
        ? db
            .from("projects")
            .select("id", { count: "exact", head: true })
            .eq("season_id", current.id)
        : Promise.resolve({ count: 0 }),
      // Every session of the member's programs with its run's season, for each
      // program's newest season (smaller sort_order is newer, as on its page).
      db
        .from("activity_sessions")
        .select("kind, held_on, program_runs!inner(seasons(name, sort_order))")
        .in(
          "kind",
          programs.map((slug) => PROGRAMS[slug].kind),
        ),
    ]);
    // After-parties belong to the Seminar before them; they are not their own event.
    const sessions = (unwrap(sessionRows) ?? []).filter(
      (row) => row.kind !== "afterparty" && !hidden.has(row.kind),
    );
    const events: StudioEvent[] = [
      ...sessions.map((row) => ({
        date: row.held_on,
        until: row.ends_on,
        title: row.title,
        note: row.note,
        kind: row.kind as SessionKind,
        kindLabel: row.session_kinds.label,
        season: row.program_runs?.seasons.name ?? row.seasons.name,
        current: Boolean(current && row.program_runs?.season_id === current.id),
      })),
      // An AIKUTHON that attendance was taken for is already a session that day.
      ...(unwrap(aikuthonRows) ?? [])
        .filter((row) => !sessions.some((s) => s.kind === "event" && s.held_on === row.starts_on))
        .map((row) => ({
          date: row.starts_on,
          until: row.ends_on && row.ends_on > row.starts_on ? row.ends_on : null,
          title: row.name,
          note: null,
          kind: "aikuthon" as const,
          kindLabel: "AIKUTHON",
          season: row.seasons.name,
          current: false,
        })),
    ].sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title, "ko"));

    const allRuns = unwrap(runRows) ?? [];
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
      },
    };
  } catch (error) {
    console.error("[studio]", error);
    return { ok: false, message: "Dashboard를 불러오지 못했습니다. 잠시 후 다시 시도하세요." };
  }
}

/** Every session of one program with its talks, newest first, for its Studio page. Studio members only. */
export async function getProgramSessions(
  accessToken: unknown,
  slug: unknown,
): Promise<ActionResult<ProgramSession[]>> {
  try {
    if (typeof slug !== "string" || !isProgram(slug))
      return { ok: false, message: "없는 프로그램입니다." };
    const db = createAdminClient();
    const member = await signedInStudioMember(db, String(accessToken ?? ""));
    if (!member) return { ok: false, message: NOT_ALLOWED };
    return { ok: true, message: "", data: await loadProgramSessions(db, slug, member.id) };
  } catch (error) {
    console.error("[studio program]", error);
    return { ok: false, message: "일정을 불러오지 못했습니다. 잠시 후 다시 시도하세요." };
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
      return { ok: false, message: "없는 일정입니다." };
    const db = createAdminClient();
    const member = await signedInStudioMember(db, String(accessToken ?? ""));
    if (!member) return { ok: false, message: NOT_ALLOWED };
    const [session] = await loadProgramSessions(db, slug, member.id, parsed.data);
    return session
      ? { ok: true, message: "", data: session }
      : { ok: false, message: "없는 일정입니다." };
  } catch (error) {
    console.error("[studio session]", error);
    return { ok: false, message: "일정을 불러오지 못했습니다. 잠시 후 다시 시도하세요." };
  }
}

/**
 * The signed-in member's own reviews of a session: one per talk, and the one
 * of the whole session kept from Notion if they wrote it. Nobody else's review
 * is ever sent.
 */
export async function getMyReviews(
  accessToken: unknown,
  sessionId: unknown,
): Promise<ActionResult<MyReviews>> {
  try {
    const parsed = idSchema.safeParse(sessionId);
    if (!parsed.success) return { ok: false, message: "없는 일정입니다." };
    const db = createAdminClient();
    const member = await signedInStudioMember(db, String(accessToken ?? ""));
    if (!member) return { ok: false, message: NOT_ALLOWED };
    const rows = unwrap(
      await db
        .from("session_reviews")
        .select("talk_id, body, revision, updated_at")
        .eq("session_id", parsed.data)
        .eq("member_id", member.id),
    );
    const reviews: MyReviews = { talks: {}, session: null };
    for (const row of rows ?? []) {
      const review = { body: row.body, revision: row.revision, savedAt: row.updated_at };
      if (row.talk_id) reviews.talks[row.talk_id] = review;
      else reviews.session = review;
    }
    return { ok: true, message: "", data: reviews };
  } catch (error) {
    console.error("[studio review]", error);
    return { ok: false, message: "리뷰를 불러오지 못했습니다. 잠시 후 다시 시도하세요." };
  }
}
