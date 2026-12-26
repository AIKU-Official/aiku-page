import { describe, expect, it } from "vitest";

import { matchMembers, peopleArgs, samePeople, type RosterMember } from "./people";

const row = (id: string, name: string, generation = "7기"): RosterMember => ({
  id,
  name,
  generation,
  grade: "senior",
});
const roster = [
  row("a", "김이나"),
  row("b", "이나래"),
  row("c", "이나래", "8기"),
  row("d", "박철수"),
];

describe("matchMembers", () => {
  it("puts names that start with what is typed first and keeps namesakes apart", () => {
    expect(matchMembers(roster, "이나", []).map((r) => r.id)).toEqual(["b", "c", "a"]);
  });

  it("leaves out who is already chosen, and shows nobody before anything is typed", () => {
    const chosen = [{ ref: "b", name: "이나래", guest: false }];
    expect(matchMembers(roster, "이나래", chosen).map((r) => r.id)).toEqual(["c"]);
    expect(matchMembers(roster, " ", [])).toEqual([]);
  });
});

it("gives members and guests apart, in order", () => {
  const people = [
    { ref: "a", name: "김이나", guest: false },
    { ref: "손님", name: "손님", guest: true },
    { ref: "b", name: "이나래", guest: false },
  ];
  expect(peopleArgs(people, "speakers")).toEqual({ speakers: ["a", "b"], guests: ["손님"] });
  expect(peopleArgs([people[1]], "speakers")).toEqual({ guests: ["손님"] });
  expect(peopleArgs([], "speakers")).toEqual({ speakers: [] });
  expect(samePeople(people, [...people])).toBe(true);
  expect(samePeople(people, [people[1], people[0], people[2]])).toBe(false);
});
