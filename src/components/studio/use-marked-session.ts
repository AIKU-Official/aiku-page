import { useEffect, useState } from "react";

import { decodeHash } from "@/lib/ui/hash";

/**
 * The anchor (sessionAnchor) of the session the page was opened at from the calendar
 * (#session-<date>), for a moment: it is brought into view and marked. Used where the
 * sessions are on the page already.
 */
export function useMarkedSession(): string | null {
  const [marked, setMarked] = useState<string | null>(null);
  useEffect(() => {
    const id = decodeHash(window.location.hash.slice(1));
    // A session still to come has no card yet: its row in the schedule instead.
    const row = id ? (document.getElementById(id) ?? document.getElementById(`${id}-row`)) : null;
    if (!row) return;
    row.scrollIntoView({ block: "center" });
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the hash is only known in the browser
    setMarked(id);
    const timer = window.setTimeout(() => setMarked(null), 4000);
    return () => window.clearTimeout(timer);
  }, []);
  return marked;
}
