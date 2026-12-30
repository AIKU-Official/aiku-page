import { useState } from "react";

import type { ProgramSession } from "@/lib/studio/types";

/**
 * A page's sessions as they stand after the member saved their own talk on it, in
 * the schedule or an opened session: a save answers with the session as it now is,
 * which stands in for the one loaded (`over`) until that one is read again. A page
 * that could not be read again keeps both.
 */
export function useChangedSessions(loaded: ProgramSession[]) {
  const [changed, setChanged] = useState<
    Record<string, { over: ProgramSession | undefined; session: ProgramSession }>
  >({});
  return {
    sessions: loaded.map((row) => {
      const change = changed[row.id];
      return change?.over === row ? change.session : row;
    }),
    change: (session: ProgramSession) => {
      const over = loaded.find((row) => row.id === session.id);
      setChanged((all) => ({ ...all, [session.id]: { over, session } }));
    },
  };
}
