import { describe, expect, it } from "vitest";

import { readOfficers } from "@/lib/members/org-chart";

import { orgChanges, orgForm } from "./org-edits";

const officers = readOfficers({
  generation: "9기",
  next_generation: "10기",
  shared_rights_day: "2027-06-01",
  handover_day: null,
  positions: [
    { title: "회장", member: { id: "a", name: "A" } },
    { title: "기획집행부장", member: { id: "b", name: "B" } },
  ],
});
const person = (id: string) => ({ ref: id, name: id.toUpperCase(), guest: false });
const before = orgForm(officers);

describe("the organisation chart", () => {
  it("reads who holds each position", () => {
    expect(officers).toMatchObject({
      generation: 9,
      next: 10,
      sharedRightsDay: "2027-06-01",
      handoverDay: null,
    });
    expect(before.회장).toEqual([person("a")]);
    expect(before.기획집행부장).toEqual([person("b")]);
    expect(before.재정총무부장).toEqual([]);
  });

  it("changes nothing when nothing changed", () => {
    expect(orgChanges(before, orgForm(officers), 9, "a")).toEqual([]);
  });

  it("adds first, and takes from whoever saves last", () => {
    const now = { ...before, 회장: [person("c")], 기획집행부장: [], 홍보전략부장: [person("b")] };
    expect(orgChanges(before, now, 9, "a")).toEqual([
      {
        name: "positions.set",
        args: { member: "c", title: "president:9", keep_others: true },
      },
      {
        name: "positions.set",
        args: { member: "b", title: "publicity_lead:9", keep_others: true },
      },
      { name: "positions.remove", args: { member: "b", title: "planning_lead:9" } },
      { name: "positions.remove", args: { member: "a", title: "president:9" } },
    ]);
  });
});
