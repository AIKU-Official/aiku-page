import { standsAlone } from "@/lib/activity/calendar";
import { pointsPeriod, seasonOn, type SeasonTerm } from "@/lib/seasons/name";
import type { SeasonDays } from "@/lib/seasons/types";

import { RETAKE_THRESHOLD } from "./rules";
import type { ActivitySemester, ActivitySession, PointEntry } from "./types";

// Attendance and points are counted per pair of seasons (winter with the 1st term,
// summer with the 2nd), a semester, and start again with the next. Pure, safe to
// import anywhere.

/** "27-겨울 · 27-1": both seasons of the semester a season is in. */
const semesterOf = (year: number, term: SeasonTerm) => pointsPeriod(year, term).seasons.join(" · ");

/** What points come to: the entries newest first, their total, and whether that means 재이수. */
export function tally(
  entries: readonly PointEntry[],
): Pick<ActivitySemester, "entries" | "total" | "atRisk"> {
  const total = Math.round(entries.reduce((sum, entry) => sum + entry.points, 0) * 10) / 10;
  return {
    entries: entries.toSorted((a, b) => (b.date ?? "").localeCompare(a.date ?? "")),
    total,
    atRisk: total <= RETAKE_THRESHOLD,
  };
}

/** What a member's record holds, each part with the id of the season it counts in. */
export type MemberRecord = {
  /** The sessions they are marked for; `order` is where the kind stands within a day (session_kinds.sort_order). */
  marks: readonly { seasonId: string; order: number; session: ActivitySession }[];
  points: readonly { seasonId: string | null; entry: PointEntry }[];
};

/**
 * A member's record by semester, newest first. Totals reset each semester, so every
 * semester is its own page; this one is there from its first day, at zero.
 */
export function semestersOf(
  seasons: readonly Omit<SeasonDays, "name" | "counts">[],
  { marks, points }: MemberRecord,
  today: string,
): ActivitySemester[] {
  const bySeason = new Map(seasons.map(({ id, year, term }) => [id, semesterOf(year, term)]));
  const semester = ({ seasonId }: { seasonId: string | null }) =>
    seasonId === null ? undefined : bySeason.get(seasonId);
  const now = seasonOn(seasons, today);
  const held = new Set([
    semesterOf(now.year, now.term),
    ...[...marks, ...points].map(semester).filter((name) => name !== undefined),
  ]);
  return [...held]
    .sort((a, b) => b.localeCompare(a))
    .map((name) => ({
      semester: name,
      sessions: marks
        .filter((mark) => semester(mark) === name && standsAlone(mark.session.kind))
        // Within one day in the order they run: lectures, paper reviews, the Seminar.
        .sort((a, b) => a.session.date.localeCompare(b.session.date) || a.order - b.order)
        .map((mark) => mark.session),
      ...tally(points.filter((point) => semester(point) === name).map((point) => point.entry)),
    }));
}
