import "server-only";

import type { ActivitySemester, PointEntry } from "@/actions/activity";
import { unwrap } from "@/lib/actions/admin-action";
import type { SeasonTerm } from "@/lib/seasons/name";
import { pointsPeriod } from "@/lib/seasons/name";
import { createAdminClient } from "@/lib/supabase/admin-client";

import { type SeasonRow } from "./period";

/** A stored season with its last day too, as the list of seasons shows it. */
export type SeasonDays = SeasonRow & { endsOn: string };

export async function loadSeasons(): Promise<SeasonDays[]> {
  const rows = unwrap(
    await createAdminClient()
      .from("seasons")
      .select("name, year, term, starts_on, ends_on, counts_points"),
  );
  return (rows ?? []).map((row) => ({
    name: row.name,
    year: row.year,
    term: row.term as SeasonTerm,
    startsOn: row.starts_on,
    endsOn: row.ends_on,
    counts: row.counts_points,
  }));
}

/** One member and their points of a period, as the panel shows them. */
export type MemberPoints = {
  id: string;
  name: string;
  /** "8기". */
  generation: string;
  points: Omit<ActivitySemester, "sessions">;
};

export const RETAKE_THRESHOLD = -5;

export const totalOf = (entries: readonly PointEntry[]) =>
  Math.round(entries.reduce((sum, entry) => sum + entry.points, 0) * 10) / 10;

/**
 * Everyone who has points (주니어 and 시니어; OB are outside them) with theirs of one
 * period, the lowest first. For the admins' page only: the caller has checked.
 */
export async function loadPoints(period: { key: string; label: string }): Promise<MemberPoints[]> {
  const db = createAdminClient();
  const seasons = unwrap(await db.from("seasons").select("id, year, term")) ?? [];
  const ids = seasons
    .filter((row) => pointsPeriod(row.year, row.term as SeasonTerm).key === period.key)
    .map((row) => row.id);
  const [members, entries] = await Promise.all([
    db
      .from("members")
      .select("id, name, generations(name)")
      .in("grade", ["junior", "senior"])
      .order("name"),
    readEntries(db, ids),
  ]);
  return (unwrap(members) ?? [])
    .map((member) => {
      const own = entries
        .filter((entry) => entry.member_id === member.id)
        .map(toEntry)
        .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));
      const total = totalOf(own);
      return {
        id: member.id,
        name: member.name,
        generation: member.generations.name,
        points: {
          semester: period.label,
          entries: own,
          total,
          atRisk: total <= RETAKE_THRESHOLD,
        },
      };
    })
    .sort((a, b) => a.points.total - b.points.total);
}

/** The period's entries, a thousand at a time: more than that do not come in one answer. */
async function readEntries(db: ReturnType<typeof createAdminClient>, seasons: string[]) {
  const size = 1000;
  const all = [];
  for (let from = 0; ; from += size) {
    const rows =
      unwrap(
        await db
          .from("member_point_entries")
          .select("member_id, held_on, title, label, points, event_id")
          .in("season_id", seasons)
          .order("member_id")
          .order("held_on")
          .order("label")
          .order("title")
          .range(from, from + size - 1),
      ) ?? [];
    all.push(...rows);
    if (rows.length < size) return all;
  }
}

/** A row of member_point_entries as the panel shows it. */
export const toEntry = (row: {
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
