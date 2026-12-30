import { useEffect, useState } from "react";

import { cardFromHash, periodsOf, SEASONS_PER_STEP, stepsDownTo } from "@/lib/projects/narrowing";
import type { Project } from "@/lib/projects/types";

/**
 * How much of a long list is open: two seasons at a time while it is `paged`, all of it
 * otherwise. Coming back to one project (#project-<id>) opens the list down to it.
 */
export function useSeasonSteps(projects: Project[], paged: boolean) {
  const periods = periodsOf(projects);
  const [steps, setSteps] = useState(() => stepsDownTo(window.location.hash, projects));
  useEffect(() => {
    // The browser looked for the hash before the projects were here.
    const card = cardFromHash(window.location.hash);
    if (card) document.getElementById(card)?.scrollIntoView({ behavior: "instant" });
  }, []);

  const open = new Set(periods.slice(0, steps * SEASONS_PER_STEP));
  return {
    isOpen: (project: Project) => !paged || open.has(project.period),
    hidden: paged ? Math.max(0, periods.length - open.size) : 0,
    openMore: () => setSteps((current) => current + 1),
  };
}
