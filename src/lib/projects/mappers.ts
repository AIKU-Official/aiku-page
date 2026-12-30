import { mapPersonMember, onRoster, type PersonMemberRow, type Roots } from "@/lib/members/mappers";
import { toRank } from "@/lib/ranks";
import type { Tables } from "@/lib/supabase/database.types";
import { type TagLinkRow, tagNames } from "@/lib/tags/names";

import { type Project } from "./types";

type ProjectPersonRow = Pick<Tables<"project_members">, "name" | "role" | "sort_order"> & {
  members: PersonMemberRow | null;
};

/** `project_members` and `project_tags` are present only when the query joined them. */
export const mapProject = (
  row: Tables<"projects"> & { project_members?: ProjectPersonRow[]; project_tags?: TagLinkRow[] },
  period: string,
  roots: Roots,
): Project => ({
  id: row.id,
  seasonId: row.season_id,
  period,
  title: row.title,
  tags: tagNames(row.project_tags),
  markdown: row.markdown,
  githubUrl: row.github_url,
  presentationPath: row.presentation_path,
  presentationName: row.presentation_name,
  imagePaths: row.image_paths,
  oneLine: row.one_line,
  awardRank: toRank(row.award_rank),
  people: onRoster(row.project_members ?? [])
    .sort(
      (a, b) =>
        Number(b.role === "lead") - Number(a.role === "lead") || a.sort_order - b.sort_order,
    )
    .map((person) => ({
      name: person.members?.name ?? person.name,
      role: person.role === "lead" ? "lead" : "member",
      member: mapPersonMember(person.members, roots),
    })),
});
