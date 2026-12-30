import { z } from "zod";

import type { Person } from "./people";
import { POSITION_TITLES, type PositionTitle } from "./positions";
import { POSITION_CODES } from "./roster-edits";

/**
 * A generation's organisation chart as positions.list answers it, and what a change
 * of it takes in operations. Apart from the chart so that it can be tested.
 */

export type Officers = {
  generation: number;
  positions: { title: PositionTitle; member: { id: string; name: string } }[];
};

const answer = z.object({
  generation: z.string(),
  positions: z.array(
    z.object({
      title: z.enum(POSITION_TITLES),
      member: z.object({ id: z.string(), name: z.string() }),
    }),
  ),
});

export function readOfficers(data: unknown): Officers {
  const row = answer.parse(data);
  return {
    generation: parseInt(row.generation, 10),
    positions: row.positions,
  };
}

export type OrgForm = Record<PositionTitle, Person[]>;

export const orgForm = ({ positions }: Officers): OrgForm =>
  Object.fromEntries(
    POSITION_TITLES.map((title) => [
      title,
      positions
        .filter((row) => row.title === title)
        .map(({ member }) => ({ ref: member.id, name: member.name, guest: false })),
    ]),
  ) as OrgForm;

export type OrgChange = {
  name: "positions.set" | "positions.remove";
  args: { member: string; title: string; generation: number; keep_others?: true };
};

/**
 * The operations that make `before` into `now`: whoever is added first, and what is
 * taken from the one who saves (`me`) last, since it may end their right to the rest.
 */
export function orgChanges(
  before: OrgForm,
  now: OrgForm,
  generation: number,
  me: string,
): OrgChange[] {
  const missing = (from: OrgForm, people: OrgForm) =>
    POSITION_TITLES.flatMap((title) =>
      people[title]
        .filter((person) => !from[title].some(({ ref }) => ref === person.ref))
        .map(({ ref }) => ({ member: ref, title: POSITION_CODES[title], generation })),
    );
  const removed = missing(now, before);
  return [
    ...missing(before, now).map((args) => ({
      name: "positions.set" as const,
      args: { ...args, keep_others: true as const },
    })),
    ...[
      ...removed.filter(({ member }) => member !== me),
      ...removed.filter(({ member }) => member === me),
    ].map((args) => ({ name: "positions.remove" as const, args })),
  ];
}
