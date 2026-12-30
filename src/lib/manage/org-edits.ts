import type { Officers } from "@/lib/members/org-chart";
import type { Person } from "@/lib/members/people";
import { POSITION_CODES, POSITION_TITLES, type PositionTitle } from "@/lib/members/positions";
import type { Step } from "@/lib/ops/steps";

/** What the editor of the organisation chart holds: whoever is in each position. */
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

/**
 * The operations that make `before` into `now`: whoever is added first, and what is
 * taken from the one who saves (`me`) last, since it may end their right to the rest.
 */
export function orgChanges(before: OrgForm, now: OrgForm, generation: number, me: string): Step[] {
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
