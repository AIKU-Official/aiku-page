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
