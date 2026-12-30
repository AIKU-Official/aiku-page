import { useState } from "react";

import type { ProgramSession } from "@/lib/studio/types";

/**
 * A page's sessions as they stand after the member saved their own talk on it, in
 * the schedule or an opened session: a save answers with the session as it now is,
 * which stands in for the one loaded until the page is read again (`reload`, after
 * an editor saved).
 */
export function useChangedSessions(loaded: ProgramSession[], readAgain: () => Promise<void>) {
  const [changed, setChanged] = useState<Record<string, ProgramSession>>({});
  return {
    sessions: loaded.map((session) => changed[session.id] ?? session),
    change: (session: ProgramSession) => setChanged((all) => ({ ...all, [session.id]: session })),
    reload: async () => {
      await readAgain();
      setChanged({});
    },
  };
}
