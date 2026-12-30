import type { SeasonDays } from "@/lib/seasons/types";
import { optionInHash } from "@/lib/ui/hash";

import type { Project } from "./types";

export const ALL_PROJECTS = "all";

/** Seasons shown as filter buttons: those with at least one project, in admin order. */
export function getProjectSeasonList(
  seasons: readonly Pick<SeasonDays, "id" | "name">[],
  projects: Pick<Project, "seasonId">[],
): string[] {
  const withProjects = new Set(projects.map((project) => project.seasonId));
  return seasons.filter((season) => withProjects.has(season.id)).map((season) => season.name);
}

const PERIOD_HASH_PREFIX = "#period-";

/** Reads the selected season from a `#period-<season>` hash, else "all". */
export const filterFromHash = (hash: string, seasons: readonly string[]): string =>
  optionInHash(hash, PERIOD_HASH_PREFIX, seasons) ?? ALL_PROJECTS;

export function hashForFilter(filter: string): string {
  return filter === ALL_PROJECTS
    ? "#projects"
    : `${PERIOD_HASH_PREFIX}${encodeURIComponent(filter)}`;
}

export function filterStatusText(
  filter: string,
  visibleCount: number,
  totalCount: number,
  narrowed = false,
): string {
  if (!totalCount) {
    return "공개된 프로젝트가 없습니다.";
  }
  const scope = filter === ALL_PROJECTS ? "전체" : filter;
  return narrowed
    ? `${scope} 프로젝트 중 조건에 맞는 ${visibleCount}개를 표시하고 있습니다.`
    : `${scope} 프로젝트 ${visibleCount}개를 표시하고 있습니다.`;
}

export function emptyFilterText(filter: string): string {
  return filter === ALL_PROJECTS
    ? "공개된 프로젝트가 없습니다."
    : `${filter} 시즌에 공개된 프로젝트가 없습니다.`;
}
