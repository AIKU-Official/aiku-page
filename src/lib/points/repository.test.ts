import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Db } from "@/lib/supabase/repository";

vi.mock("server-only", () => ({}));

import { PointsRepository } from "./repository";

const season = (id: string, year: number, term: string, starts_on: string, ends_on: string) => ({
  id,
  name: id,
  year,
  term,
  starts_on,
  ends_on,
  counts_points: true,
});
const SEASONS = [
  season("winter", 2027, "winter", "2027-01-12", "2027-02-28"),
  season("autumn", 2026, "2", "2026-09-01", "2027-01-11"),
  season("summer", 2026, "summer", "2026-07-09", "2026-08-31"),
];

/** A database of the seasons, a member of the 7기 with one entry, and the grades of each period. */
function fakeDb(grades: Record<string, string>) {
  const rows: Record<string, unknown[]> = {
    seasons: SEASONS,
    attendance: [],
    member_point_entries: [
      {
        season_id: "autumn",
        held_on: "2026-09-10",
        title: "도움",
        label: "가점",
        points: 1,
        event_id: null,
      },
    ],
  };
  // A query answers the same whatever is asked of it further.
  const query = (data: unknown): unknown => ({
    select: () => query(data),
    eq: () => query(data),
    order: () => query(data),
    maybeSingle: () => query((data as unknown[])[0] ?? null),
    then: (done: (answer: unknown) => unknown) => Promise.resolve({ data, error: null }).then(done),
  });
  const rpc = vi.fn((_name: string, { p_seasons }: { p_seasons: string[] }) => {
    const grade = grades[p_seasons.toSorted().join("+")];
    return query(grade ? [{ member_id: "m", grade }] : []);
  });
  return { db: { from: (table: string) => query(rows[table]), rpc } as unknown as Db, rpc };
}

describe("a member's own points", () => {
  // The 9기 are on the roster, so the 7기 are OB there, while 26-2 lasts until their OT.
  const grades = { "autumn+summer": "senior", winter: "ob" };
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  const on = (day: string) => vi.setSystemTime(new Date(`${day}T12:00:00+09:00`));

  it("are theirs while the period in which they are 시니어 lasts", async () => {
    on("2027-01-11");
    const { db, rpc } = fakeDb(grades);
    const activity = await new PointsRepository(db).ofMember("m");
    expect(rpc).toHaveBeenCalledWith("grades_in", { p_seasons: ["autumn", "summer"] });
    expect(activity?.ob).toBe(false);
    expect(activity?.semesters.map(({ semester, total }) => [semester, total])).toEqual([
      ["26-여름 · 26-2", 1],
    ]);
  });

  it("are not shown from the season in which they are OB", async () => {
    on("2027-01-12");
    expect(await new PointsRepository(fakeDb(grades).db).ofMember("m")).toEqual({
      ob: true,
      semesters: [],
    });
  });

  it("are nobody's for an id that is not on the roster", async () => {
    on("2027-01-11");
    expect(await new PointsRepository(fakeDb({}).db).ofMember("m")).toBeNull();
  });
});
