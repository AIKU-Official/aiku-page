import { peopleArgs, samePeople, type Person } from "@/lib/members/people";
import type { Rank } from "@/lib/ranks";

// An AIKUTHON's winners while they are edited (AikuthonEditor), and the
// aikuthons.awards_set calls that make the stored ones like them. Apart from the
// form so that what a save sends can be tested.

export type AwardTeam = {
  /** Tells the teams of the form apart; never sent. */
  key: string;
  /** The rank and name it is stored under; null for a team added here. */
  stored: { rank: Rank; name: string } | null;
  rank: Rank;
  name: string;
  people: Person[];
};

export type AwardsDraft = {
  teams: AwardTeam[];
  /** The prizes' own names by rank ("최우수상"); "" where a rank is called by its number. */
  prizes: Record<Rank, string>;
};

/**
 * What aikuthons.awards_set is given, one call a team, in an order it takes:
 * teams that left a rank first, then the ones that stay, then new ones (`add`
 * where the rank has a team already), and the ranks' prize names last.
 */
export function awardSteps(before: AwardsDraft, after: AwardsDraft): Record<string, unknown>[] {
  const named = (name: string) => (name ? { team: name } : {});
  const stays = (team: AwardTeam) => team.stored?.rank === team.rank;
  const kept = new Set(after.teams.filter(stays).map((team) => team.key));
  const gone = before.teams.filter((team) => !kept.has(team.key));
  // How many teams each rank has as the calls go through.
  const held = new Map<Rank, number>();
  for (const team of before.teams) held.set(team.rank, (held.get(team.rank) ?? 0) + 1);
  for (const team of gone) held.set(team.rank, held.get(team.rank)! - 1);

  const changes = after.teams.filter(stays).flatMap((team) => {
    const old = before.teams.find((other) => other.key === team.key)!;
    const name = team.name.trim();
    const changed = {
      ...(name !== old.name ? { team_name: name } : {}),
      ...(samePeople(team.people, old.people) ? {} : peopleArgs(team.people, "members")),
    };
    return Object.keys(changed).length ? [{ rank: team.rank, ...named(old.name), ...changed }] : [];
  });
  const added = after.teams
    .filter((team) => !stays(team))
    .map((team) => {
      const others = held.get(team.rank) ?? 0;
      held.set(team.rank, others + 1);
      return {
        rank: team.rank,
        ...(others ? { add: true } : {}),
        ...(others || team.name.trim() ? { team_name: team.name.trim() } : {}),
        ...peopleArgs(team.people, "members"),
      };
    });
  const prizes = ([1, 2, 3] as const).flatMap((rank) => {
    const first = after.teams.find((team) => team.rank === rank);
    const prize = after.prizes[rank].trim();
    // A rank emptied and filled again has lost its name with its last team.
    const fresh = !after.teams.some((team) => team.rank === rank && stays(team));
    return first && (fresh ? prize !== "" : prize !== before.prizes[rank])
      ? [{ rank, ...named(first.name.trim()), prize }]
      : [];
  });
  return [
    ...gone.map((team) => ({ rank: team.rank, ...named(team.name), remove: true })),
    ...changes,
    ...added,
    ...prizes,
  ];
}
