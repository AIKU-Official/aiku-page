import "server-only";

import { AccessRepository } from "@/lib/access/repository";
import { PERSON_MEMBER_SELECT } from "@/lib/members/positions";
import { toRank } from "@/lib/ranks";
import type { Season } from "@/lib/seasons/types";
import { Repository } from "@/lib/supabase/repository";
import { unwrap } from "@/lib/supabase/unwrap";

import { mapProject } from "./mappers";
import type { ProfileProject, Project } from "./types";

export type ProjectArchive = {
  /** Newest first. */
  seasons: Season[];
  /** Ordered by season, then by the admin-defined order within each season. */
  projects: Project[];
};

const PROJECT_SELECT =
  `*, seasons(name), project_tags(sort_order, tags(name)), project_members(name, role, sort_order, ${PERSON_MEMBER_SELECT})` as const;

/**
 * AIKU's projects, which are for its members: whoever calls this has checked who is
 * asking (ProjectViewer).
 */
export class ProjectRepository extends Repository {
  /** One project, or null when there is none with this id. */
  async find(id: string): Promise<Project | null> {
    const [answer, roots] = await Promise.all([
      this.db.from("projects").select(PROJECT_SELECT).eq("id", id).maybeSingle(),
      new AccessRepository(this.db).roots(),
    ]);
    const row = unwrap(answer);
    return row && mapProject(row, row.seasons?.name ?? "", roots);
  }

  /** Every project with its season. */
  async archive(): Promise<ProjectArchive> {
    const [seasonRows, projectRows, roots] = await Promise.all([
      this.db.from("seasons").select("id, name").order("sort_order").order("created_at"),
      this.db
        .from("projects")
        .select(PROJECT_SELECT)
        .order("sort_order")
        .order("created_at", { ascending: false }),
      new AccessRepository(this.db).roots(),
    ]);
    const seasons = this.rows(seasonRows);
    const place = new Map(seasons.map(({ id }, index) => [id, index]));
    const projects = this.rows(projectRows)
      .map((row) => mapProject(row, row.seasons?.name ?? "", roots))
      // By season; within one, prize winners first in rank order, then the admin order.
      .sort(
        (a, b) =>
          (place.get(a.seasonId) ?? 0) - (place.get(b.seasonId) ?? 0) ||
          (a.awardRank ?? 9) - (b.awardRank ?? 9),
      );
    return { seasons, projects };
  }

  /** The projects a member took part in, newest season first, for their profile. */
  async ofMember(memberId: string): Promise<ProfileProject[]> {
    const taken = this.rows(
      await this.db
        .from("project_members")
        .select("role, projects(id, title, one_line, award_rank, seasons(name, sort_order))")
        .eq("member_id", memberId),
    );
    return taken
      .sort((a, b) => a.projects.seasons.sort_order - b.projects.seasons.sort_order)
      .map(({ role, projects: project }) => ({
        id: project.id,
        title: project.title,
        season: project.seasons.name,
        role: role === "lead" ? "lead" : "member",
        awardRank: toRank(project.award_rank),
        oneLine: project.one_line,
      }));
  }

  /** How many projects a season has. */
  async countIn(seasonId: string): Promise<number> {
    const { count, error } = await this.db
      .from("projects")
      .select("id", { count: "exact", head: true })
      .eq("season_id", seasonId);
    unwrap({ data: null, error });
    return count ?? 0;
  }
}
