import "server-only";

import type { AttendanceStatus, SessionKind } from "@/lib/activity/calendar";
import { isOb } from "@/lib/members/grades";
import { pointsPeriod } from "@/lib/seasons/name";
import { SeasonRepository } from "@/lib/seasons/repository";
import { allRows } from "@/lib/supabase/all-rows";
import { Repository } from "@/lib/supabase/repository";
import { unwrap } from "@/lib/supabase/unwrap";
import { todayInKorea } from "@/lib/time/days";

import { semestersOf, tally } from "./semesters";
import type { ActivitySemester, MyActivity, PointEntry } from "./types";

/** One member and their points of a period, as the panel shows them. */
export type MemberPoints = {
  id: string;
  name: string;
  /** "8기". */
  generation: string;
  points: Omit<ActivitySemester, "sessions">;
};

/** A row of member_point_entries as the panel shows it. */
const toEntry = (row: {
  held_on: string | null;
  title: string | null;
  label: string | null;
  points: number | null;
  event_id: string | null;
}): PointEntry => ({
  date: row.held_on,
  title: row.title ?? "",
  label: row.label ?? "",
  points: Number(row.points ?? 0),
  event: row.event_id,
});

/**
 * The members' attendance and points, which are only for the member they belong to and
 * for admins: the caller has checked who is asking.
 */
export class PointsRepository extends Repository {
  /**
   * Everyone who has points in a period (its 주니어 and 시니어, by the generations active in
   * it; OB are outside them) with theirs, the lowest first.
   */
  async ofPeriod(period: { key: string; label: string }): Promise<MemberPoints[]> {
    const seasons = (await new SeasonRepository(this.db).all())
      .filter(({ year, term }) => pointsPeriod(year, term).key === period.key)
      .map(({ id }) => id);
    const [members, grades, entries] = await Promise.all([
      this.db.from("members").select("id, name, generations(name)").order("name"),
      this.db.rpc("grades_in", { p_seasons: seasons }),
      this.entriesIn(seasons),
    ]);
    const active = new Set(
      this.rows(grades)
        .filter(({ grade }) => grade === "junior" || grade === "senior")
        .map(({ member_id }) => member_id),
    );
    return this.rows(members)
      .filter(({ id }) => active.has(id))
      .map((member) => ({
        id: member.id,
        name: member.name,
        generation: member.generations.name,
        points: {
          semester: period.label,
          ...tally(entries.filter((entry) => entry.member_id === member.id).map(toEntry)),
        },
      }))
      .sort((a, b) => a.points.total - b.points.total);
  }

  /**
   * One member's attendance and points by semester, none for an OB; null for an id that
   * is not on the roster.
   */
  async ofMember(memberId: string): Promise<MyActivity | null> {
    const member = unwrap(
      await this.db.from("members").select("grade").eq("id", memberId).maybeSingle(),
    );
    if (!member) return null;
    if (isOb(member.grade)) return { ob: true, semesters: [] };

    const [seasons, marks, entries] = await Promise.all([
      new SeasonRepository(this.db).all(),
      this.db
        .from("attendance")
        .select(
          "status, reason, activity_sessions(title, kind, held_on, season_id, session_kinds(label, sort_order))",
        )
        .eq("member_id", memberId),
      this.db
        .from("member_point_entries")
        .select("season_id, held_on, title, label, points, event_id")
        .eq("member_id", memberId),
    ]);
    const record = {
      marks: this.rows(marks).map(({ status, reason, activity_sessions: session }) => ({
        seasonId: session.season_id,
        order: session.session_kinds.sort_order,
        session: {
          date: session.held_on,
          title: session.title,
          kind: session.kind as SessionKind,
          kindLabel: session.session_kinds.label,
          status: status as AttendanceStatus,
          reason,
        },
      })),
      points: this.rows(entries).map((row) => ({ seasonId: row.season_id, entry: toEntry(row) })),
    };
    return { ob: false, semesters: semestersOf(seasons, record, todayInKorea()) };
  }

  /** The points of some seasons, in an order that is the same each time (allRows). */
  private entriesIn(seasons: string[]) {
    return allRows((from, to) =>
      this.db
        .from("member_point_entries")
        .select("member_id, held_on, title, label, points, event_id")
        .in("season_id", seasons)
        .order("member_id")
        .order("held_on")
        .order("label")
        .order("title")
        .range(from, to),
    );
  }
}
