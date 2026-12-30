import "server-only";

import { mapProject, mapSeason } from "@/lib/data/mappers";
import { unwrap } from "@/lib/actions/admin-action";
import type { ProfileProject } from "@/lib/members/profile";
import { PERSON_MEMBER_SELECT } from "@/lib/members/positions";
import { rootMemberIds } from "@/lib/members/root";
import { toRank } from "@/lib/ranks";
import type { createAdminClient } from "@/lib/supabase/admin-client";
import type { Project, Season } from "@/lib/types";

// Projects are for AIKU's members: read with the server's client, only after
// the caller has checked who is asking (src/actions/projects.ts).

type Db = ReturnType<typeof createAdminClient>;

export type ProjectArchive = {
  seasons: Season[];
  /** Ordered by season, then by the admin-defined order within each season. */
  projects: Project[];
};

const PROJECT_SELECT =
  `*, seasons(name), project_tags(sort_order, tags(name)), project_members(name, role, sort_order, ${PERSON_MEMBER_SELECT})` as const;

/** One project with its season name, or null when there is none with this id. */
export async function loadProject(db: Db, id: string): Promise<Project | null> {
  const [{ data, error }, roots] = await Promise.all([
    db.from("projects").select(PROJECT_SELECT).eq("id", id).maybeSingle(),
    rootMemberIds(),
  ]);
  if (error) throw new Error(error.message);
  return data ? mapProject(data, data.seasons?.name ?? "", roots) : null;
}

/** Every stored season's name, newest first. */
export async function loadSeasonNames(db: Db): Promise<string[]> {
  const rows = unwrap(await db.from("seasons").select("name").order("sort_order"));
  return (rows ?? []).map((row) => row.name);
}

export async function loadProjectArchive(db: Db): Promise<ProjectArchive> {
  const [seasonResult, projectResult, roots] = await Promise.all([
    db.from("seasons").select("id, name").order("sort_order").order("created_at"),
    db
      .from("projects")
      .select(PROJECT_SELECT)
      .order("sort_order")
      .order("created_at", { ascending: false }),
    rootMemberIds(),
  ]);

  if (seasonResult.error) throw new Error(seasonResult.error.message);
  if (projectResult.error) throw new Error(projectResult.error.message);

  const seasons = (seasonResult.data ?? []).map(mapSeason);
  const seasonRank = new Map(seasons.map((season, index) => [season.id, index]));
  const seasonName = new Map(seasons.map((season) => [season.id, season.name]));

  const projects = (projectResult.data ?? [])
    .map((row) => mapProject(row, seasonName.get(row.season_id) ?? "", roots))
    // By season; within one, prize winners first in rank order, then the admin order.
    .sort(
      (a, b) =>
        (seasonRank.get(a.seasonId) ?? 0) - (seasonRank.get(b.seasonId) ?? 0) ||
        (a.awardRank ?? 9) - (b.awardRank ?? 9),
    );

  return { seasons, projects };
}

/** The projects a member took part in, newest season first, for their profile. */
export async function loadMemberProjects(db: Db, memberId: string): Promise<ProfileProject[]> {
  const taken = unwrap(
    await db
      .from("project_members")
      .select("role, projects(id, title, one_line, award_rank, seasons(name, sort_order))")
      .eq("member_id", memberId),
  );
  return (taken ?? [])
    .sort((a, b) => a.projects.seasons.sort_order - b.projects.seasons.sort_order)
    .map(({ role, projects: project }) => ({
      id: project.id,
      title: project.title,
      season: project.seasons.name,
      role: role === "leader" ? "leader" : "member",
      awardRank: toRank(project.award_rank),
      oneLine: project.one_line,
    }));
}
