import { toAikuthonKind } from "@/lib/aikuthons/kinds";
import { eventPeople, type EventPersonRow, type Roots } from "@/lib/members/mappers";
import { isRank, type Rank } from "@/lib/ranks";
import type { Tables } from "@/lib/supabase/database.types";
import { type TagLinkRow, tagNames } from "@/lib/tags/names";

import { type Aikuthon, type AikuthonPartnerRole } from "./types";

type AikuthonRow = Omit<
  Tables<"aikuthons">,
  | "season_id"
  | "source_key"
  | "created_at"
  | "updated_at"
  | "task_title"
  | "task_description"
  | "metric"
  | "competition_url"
  | "teams_revealed_at"
> & {
  aikuthon_tags: TagLinkRow[];
  aikuthon_partners: Pick<Tables<"aikuthon_partners">, "name" | "role" | "sort_order">[];
  aikuthon_tracks: Pick<Tables<"aikuthon_tracks">, "name" | "sort_order">[];
  aikuthon_awards: (Pick<
    Tables<"aikuthon_awards">,
    "rank" | "prize" | "team_name" | "sort_order"
  > & {
    aikuthon_award_members: EventPersonRow[];
  })[];
  aikuthon_organizers: EventPersonRow[];
  /** Absent from a build against a database without teams yet; empty until they are revealed. */
  aikuthon_teams?: (Pick<Tables<"aikuthon_teams">, "number"> & {
    aikuthon_team_members: EventPersonRow[];
  })[];
};

const partnerRole = (role: string): AikuthonPartnerRole =>
  role === "supervisor" || role === "sponsor" ? role : "co_host";

/** A revealed contest's task (revealed_aikuthon_tasks). */
export type AikuthonTask = {
  task_title: string;
  task_description: string;
  metric: string;
  competition_url: string | null;
};

/** An AIKUTHON from its row, and its task when revealed (null: hidden, shown empty). */
export const mapAikuthon = (
  row: AikuthonRow,
  task: AikuthonTask | null,
  roots: Roots,
): Aikuthon => ({
  id: row.id,
  edition: row.edition,
  kind: toAikuthonKind(row.kind),
  format: row.format === "hackathon" ? "hackathon" : "datathon",
  name: row.name,
  startsOn: row.starts_on,
  datePrecision: row.date_precision === "month" ? "month" : "day",
  endsOn: row.ends_on,
  venue: row.venue,
  mode: row.mode === "online" ? "online" : "offline",
  overnight: row.overnight,
  teamSize:
    row.team_size_min === null
      ? null
      : { min: row.team_size_min, max: row.team_size_max ?? row.team_size_min },
  platform: row.platform,
  partners: [...row.aikuthon_partners]
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((partner) => ({
      name: partner.name,
      role: partnerRole(partner.role),
    })),
  tracks: [...row.aikuthon_tracks]
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((track) => track.name),
  taskTitle: task?.task_title ?? "",
  taskDescription: task?.task_description ?? "",
  metric: task?.metric ?? "",
  tags: task ? tagNames(row.aikuthon_tags) : [],
  competitionUrl: task?.competition_url ?? null,
  taskRevealed: task !== null,
  awards: [...row.aikuthon_awards]
    .filter((award) => isRank(award.rank))
    .sort((a, b) => a.rank - b.rank || a.sort_order - b.sort_order)
    .map((award) => ({
      rank: award.rank as Rank,
      prize: award.prize,
      teamName: award.team_name,
      people: eventPeople(award.aikuthon_award_members, roots),
    }))
    // A team none of whose members is on the roster is not shown.
    .filter((award) => award.people.length > 0),
  organizers: eventPeople(row.aikuthon_organizers, roots),
  teams: [...(row.aikuthon_teams ?? [])]
    .sort((a, b) => a.number - b.number)
    .map((team) => ({
      number: team.number,
      people: eventPeople(team.aikuthon_team_members, roots),
    })),
  // "?? null": a build against a database without these columns yet reads them as unset.
  schedule: {
    announcedFrom: row.announced_from ?? null,
    applyOpensOn: row.apply_opens_on ?? null,
    applyClosesOn: row.apply_closes_on ?? null,
    applyUrl: row.apply_url ?? null,
    announcedUntil: row.announced_until ?? null,
  },
});
