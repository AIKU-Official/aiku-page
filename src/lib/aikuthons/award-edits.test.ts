import { describe, expect, it } from "vitest";

import { awardSteps, type AwardsDraft, type AwardTeam } from "./award-edits";

const person = (name: string, guest = false) => ({ ref: name, name, guest });
const team = (key: string, rank: 1 | 2 | 3, name: string, people = [person(key)]): AwardTeam => ({
  key,
  stored: { rank, name },
  rank,
  name,
  people,
});
const before: AwardsDraft = {
  teams: [team("a", 1, "유자"), team("b", 2, "7팀"), team("c", 2, "8팀")],
  prizes: { 1: "대상", 2: "", 3: "" },
};

describe("an AIKUTHON's winners being edited", () => {
  it("sends nothing when nothing changed", () => {
    expect(awardSteps(before, { ...before, teams: before.teams.map((t) => ({ ...t })) })).toEqual(
      [],
    );
  });

  it("names the team it changes, and gives a rank's prize once", () => {
    const [a, b, c] = before.teams;
    const people = [person("b"), person("손님", true)];
    expect(
      awardSteps(before, {
        teams: [a, { ...b, name: "칠팀", people }, c],
        prizes: { ...before.prizes, 2: "최우수상" },
      }),
    ).toEqual([
      { rank: 2, team: "7팀", team_name: "칠팀", members: ["b"], guests: ["손님"] },
      { rank: 2, team: "칠팀", prize: "최우수상" },
    ]);
  });

  it("takes teams off first, then adds beside the ones left", () => {
    const [a, b, c] = before.teams;
    const fresh: AwardTeam = { key: "d", stored: null, rank: 3, name: "", people: [person("d")] };
    expect(awardSteps(before, { ...before, teams: [{ ...a, rank: 2 }, b, fresh] })).toEqual([
      { rank: 1, team: "유자", remove: true },
      { rank: 2, team: c.name, remove: true },
      { rank: 2, add: true, team_name: "유자", members: ["a"] },
      { rank: 3, members: ["d"] },
    ]);
  });

  it("gives a rank its prize again when all its teams are new", () => {
    const fresh: AwardTeam = {
      key: "d",
      stored: null,
      rank: 1,
      name: "새 팀",
      people: [person("d")],
    };
    expect(awardSteps(before, { ...before, teams: [fresh, ...before.teams.slice(1)] })).toEqual([
      { rank: 1, team: "유자", remove: true },
      { rank: 1, team_name: "새 팀", members: ["d"] },
      { rank: 1, team: "새 팀", prize: "대상" },
    ]);
  });
});
