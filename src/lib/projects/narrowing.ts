import { ALL_PROJECTS } from "./filter";
import type { Project } from "./types";

// The archive's rules beyond the season chosen (filter.ts): prizes, field tags, and how much
// of the full list is open. Pure, safe to import anywhere.

/**
 * What the projects are narrowed to: a season or ALL_PROJECTS, and within it prizes and tags.
 * Several of each may be on, and a project with any of the chosen ones matches.
 */
export type ProjectChoice = {
  season: string;
  ranks: readonly number[];
  tags: readonly string[];
};

export const matchesChoice = (
  project: Pick<Project, "period" | "awardRank" | "tags">,
  { season, ranks, tags }: ProjectChoice,
): boolean =>
  (season === ALL_PROJECTS || project.period === season) &&
  (!ranks.length || (project.awardRank !== null && ranks.includes(project.awardRank))) &&
  (!tags.length || project.tags.some((tag) => tags.includes(tag)));

/** The field tags with how many projects have each, the most used first. */
export function countTags(projects: readonly Pick<Project, "tags">[]): [string, number][] {
  const counts = new Map<string, number>();
  for (const { tags } of projects) {
    for (const tag of tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "ko"));
}

/** The seasons that have projects, in the projects' own order. */
export const periodsOf = (projects: readonly Pick<Project, "period">[]): string[] => [
  ...new Set(projects.map((project) => project.period)),
];

/** Seasons listed at first in the full view, and added by each "더보기". */
export const SEASONS_PER_STEP = 2;

/** The address of a project's card in the list. */
const CARD_HASH_PREFIX = "#project-";

/** How many steps the full list opens with: down to the project the address names, if any. */
export function stepsDownTo(
  hash: string,
  projects: readonly Pick<Project, "id" | "period">[],
): number {
  const at = projects.find((project) => `${CARD_HASH_PREFIX}${project.id}` === hash);
  return at ? Math.floor(periodsOf(projects).indexOf(at.period) / SEASONS_PER_STEP) + 1 : 1;
}

/** The id of the card an address names; null for any other address. */
export const cardFromHash = (hash: string): string | null =>
  hash.startsWith(CARD_HASH_PREFIX) ? hash.slice(1) : null;
