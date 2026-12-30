import { type AccessLevel, isAdminLevel } from "@/lib/access/rights";

import { forgetRoster } from "./PeopleInput";
import { useOperations } from "./use-operations";

/**
 * useOperations for what changes the roster: grades, positions and rights. The names the
 * fields suggest are read again, and whoever gave up their own right to 운영자's pages
 * (an answer's `your_access`) is led out of them.
 */
export function useRosterOperations(onSaved: () => void) {
  return useOperations((results) => {
    forgetRoster();
    const mine = results
      .map((result) => (result as { your_access?: { after: AccessLevel } } | null)?.your_access)
      .findLast((change) => change !== undefined)?.after;
    if (mine && !isAdminLevel(mine)) window.location.assign("/");
    else onSaved();
  });
}
