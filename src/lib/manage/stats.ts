/**
 * The overview's figures (overview.stats) as its plots draw them. Pure, so that it
 * can be tested and used in the browser.
 */

export type Rate = { generation: number; attended: number; marked: number };

export type OverviewStats = {
  counts_points: boolean;
  /** 재이수 기준. */
  threshold: number;
  /** The active generations that sessions asked for, oldest first. */
  generations: number[];
  months: { month: string; rates: Rate[] }[];
  programs: { program: string; rates: Rate[] }[];
  /** Every 주니어 and 시니어; `points` null while none are counted. */
  members: {
    id: string;
    name: string;
    generation: number;
    points: number | null;
    absences: number;
    talks: number;
  }[];
};

export type StatsMember = OverviewStats["members"][number];

/** A column of a distribution: who is in it. */
export type Bucket = { key: string; label: string; name: string; members: StatsMember[] };

/** In whole per cent; null when nobody was asked for. */
export const percent = (rate: Rate | undefined): number | null =>
  rate?.marked ? Math.round((rate.attended / rate.marked) * 100) : null;

/** The lines behind a chart of rates: up to 100, from a round number below the lowest but never above 80. */
export function rateTicks(values: readonly (number | null)[]): number[] {
  const known = values.filter((value) => value !== null);
  const floor = Math.min(80, Math.floor(Math.min(100, ...known) / 20) * 20);
  const step = floor === 80 ? 5 : 20;
  return Array.from({ length: (100 - floor) / step + 1 }, (_, index) => floor + index * step);
}

/** Members by how many times something happened to them, the last column for `last` or more. */
export const countBuckets = (
  members: readonly StatsMember[],
  of: (member: StatsMember) => number,
  last = 5,
): Bucket[] => {
  const top = Math.min(last, Math.max(3, ...members.map(of)));
  return Array.from({ length: top + 1 }, (_, count) => {
    const open = count === last;
    return {
      key: String(count),
      label: open ? `${count}+` : String(count),
      name: open ? `${count}회 이상` : `${count}회`,
      members: members.filter((member) => (open ? of(member) >= count : of(member) === count)),
    };
  });
};

/**
 * Members by their points: a column for the threshold and below, one for each whole
 * point above it (-4.5 is with -4, as it is not at -5 yet), and one for 5 or more.
 */
export function pointBuckets(members: readonly StatsMember[], threshold: number): Bucket[] {
  const last = 5;
  const column = (points: number) =>
    points <= threshold ? threshold : Math.min(last, Math.trunc(points));
  return Array.from({ length: last - threshold + 1 }, (_, index) => {
    const at = threshold + index;
    return {
      key: String(at),
      label: at > 0 ? `+${at}` : String(at),
      name:
        at === threshold
          ? `${at}점 이하 (재이수 기준)`
          : at === last
            ? `+${at}점 이상`
            : `${at > 0 ? "+" : ""}${at}점`,
      members: members.filter(({ points }) => points !== null && column(points) === at),
    };
  });
}
