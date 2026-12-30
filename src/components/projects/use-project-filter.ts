import { useState } from "react";

import { ALL_PROJECTS, filterFromHash, hashForFilter } from "@/lib/projects/filter";
import { matchesChoice, type ProjectChoice } from "@/lib/projects/narrowing";
import type { Project } from "@/lib/projects/types";
import { useHashChoice } from "@/lib/ui/use-hash-choice";

const toggled = <T>(list: readonly T[], value: T) =>
  list.includes(value) ? list.filter((item) => item !== value) : [...list, value];

/**
 * What the archive is narrowed to: the season, kept in the address, and within it prizes and
 * field tags. `narrowed` when either of those two is on.
 */
export function useProjectFilter(seasons: string[]) {
  const [season, setSeason] = useHashChoice((hash) => filterFromHash(hash, seasons), hashForFilter);
  const [ranks, setRanks] = useState<readonly number[]>([]);
  const [tags, setTags] = useState<readonly string[]>([]);
  const choice: ProjectChoice = { season, ranks, tags };
  return {
    ...choice,
    narrowed: ranks.length > 0 || tags.length > 0,
    matches: (project: Project) => matchesChoice(project, choice),
    setSeason,
    toggleRank: (rank: number) => setRanks((current) => toggled(current, rank)),
    toggleTag: (tag: string) => setTags((current) => toggled(current, tag)),
    reset: () => {
      setRanks([]);
      setTags([]);
      setSeason(ALL_PROJECTS);
    },
  };
}

export type ProjectFilter = ReturnType<typeof useProjectFilter>;
