import { type Bucket, type OverviewStats, percent, type StatsMember } from "./stats";

// How the overview's figures are told apart by generation in its plots. Pure, like stats.ts.

/**
 * The generations a period's plots show, oldest first as the members have it: those whom a
 * session asked for, and those active now.
 */
export const plottedGenerations = ({ generations, members }: OverviewStats): number[] =>
  [...new Set([...generations, ...members.map(({ generation }) => generation)])].sort(
    (a, b) => a - b,
  );

/** One generation's attendance by month as a line: its rates, and what each is made of ("31 / 38"). */
export function monthlyRates({ months }: OverviewStats, generation: number) {
  const rates = months.map((month) => month.rates.find((rate) => rate.generation === generation));
  return {
    values: rates.map(percent),
    details: rates.map((rate) => (rate ? `${rate.attended} / ${rate.marked}` : null)),
  };
}

/** The columns of a distribution, each in one part a generation; `label` names a person in it. */
export const splitColumns = <Plotted extends { generation: number }>(
  buckets: readonly Bucket[],
  plotted: readonly Plotted[],
  label = ({ name }: StatsMember) => name,
) =>
  buckets.map(({ members, ...bucket }) => ({
    ...bucket,
    parts: plotted.map((group) => ({
      ...group,
      people: members.filter(({ generation }) => generation === group.generation).map(label),
    })),
  }));
