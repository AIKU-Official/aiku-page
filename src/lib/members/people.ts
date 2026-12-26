/**
 * People being put on something (a talk's presenters, a project's members), as the
 * operations take them: roster members by id, others as plain names. Apart from
 * the input (PeopleInput) so the rules can be tested.
 */

/** Someone chosen. `ref` is what an operation is given: a member's id or "홍길동(7)", or a guest's name. */
export type Person = { ref: string; name: string; guest: boolean };

/** Someone as the operations answer with them ({ name, member_id }). */
export const storedPerson = (row: { name: string; member_id: string | null }): Person => ({
  ref: row.member_id ?? row.name,
  name: row.name,
  guest: row.member_id === null,
});

/** A member of the roster to choose from. */
export type RosterMember = {
  id: string;
  name: string;
  /** "7기". */
  generation: string;
  grade: string;
};

/**
 * The two lists an operation takes, roster members under `key` ("speakers",
 * "members") and the others as `guests`, each in order. An empty list is given
 * only to say that there is no one at all.
 */
export function peopleArgs(people: readonly Person[], key: string): Record<string, string[]> {
  const members = people.filter((person) => !person.guest).map((person) => person.ref);
  const guests = people.filter((person) => person.guest).map((person) => person.ref);
  return {
    ...(members.length || !guests.length ? { [key]: members } : {}),
    ...(guests.length ? { guests } : {}),
  };
}

export const samePeople = (a: readonly Person[], b: readonly Person[]) =>
  a.length === b.length && a.every((person, i) => person.ref === b[i].ref);

const MAX_SHOWN = 8;

/**
 * Members whose name has what is typed, those it starts with first; the ones
 * already chosen are left out. Namesakes are told apart by their generation.
 */
export function matchMembers(
  roster: readonly RosterMember[],
  typed: string,
  chosen: readonly Person[],
): RosterMember[] {
  const wanted = typed.trim();
  if (!wanted) return [];
  const taken = new Set(chosen.map((person) => person.ref));
  const found = roster.filter((row) => row.name.includes(wanted) && !taken.has(row.id));
  return [
    ...found.filter((row) => row.name.startsWith(wanted)),
    ...found.filter((row) => !row.name.startsWith(wanted)),
  ].slice(0, MAX_SHOWN);
}
