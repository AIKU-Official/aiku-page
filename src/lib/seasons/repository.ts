import "server-only";

import { Repository } from "@/lib/supabase/repository";
import { unwrap } from "@/lib/supabase/unwrap";

import type { SeasonTerm } from "./name";

/** A stored season with its days, as the list of seasons and the periods of points need it. */
export type SeasonDays = {
  id: string;
  name: string;
  year: number;
  term: SeasonTerm;
  startsOn: string;
  endsOn: string;
  /** Its attendance and points count towards the total. */
  counts: boolean;
};

type SeasonRow = {
  id: string;
  name: string;
  year: number;
  term: string;
  starts_on: string;
  ends_on: string;
  counts_points: boolean;
};

const SEASON_COLUMNS = "id, name, year, term, starts_on, ends_on, counts_points" as const;

const toSeason = (row: SeasonRow): SeasonDays => ({
  id: row.id,
  name: row.name,
  year: row.year,
  term: row.term as SeasonTerm,
  startsOn: row.starts_on,
  endsOn: row.ends_on,
  counts: row.counts_points,
});

/** AIKU's seasons, the unit of time of everything the site keeps. */
export class SeasonRepository extends Repository {
  /** Every stored season, newest first. */
  async all(): Promise<SeasonDays[]> {
    return this.rows(await this.db.from("seasons").select(SEASON_COLUMNS).order("sort_order")).map(
      toSeason,
    );
  }

  /** The stored season a day falls in, or null when that one is not stored yet. */
  async on(day: string): Promise<SeasonDays | null> {
    const row = unwrap(
      await this.db
        .from("seasons")
        .select(SEASON_COLUMNS)
        .lte("starts_on", day)
        .gte("ends_on", day)
        .maybeSingle(),
    );
    return row && toSeason(row);
  }
}
