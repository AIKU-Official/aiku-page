"use client";

import { useCallback, useSyncExternalStore } from "react";

/**
 * Something whose state follows the clock (a recruiting round, an AIKUTHON's
 * schedule), read in the browser so a page built ahead changes on time: at
 * each moment `nextChange` names, every minute (for days left) and when the
 * tab comes back. The page as built shows the state at `checkedAt` until it
 * hydrates. `stateAt` answers a string so React can compare it; both functions
 * are module-level, so `subject` alone decides when to subscribe again.
 */
export function useTimedState<T>(
  subject: T,
  stateAt: (subject: T, now: number) => string,
  nextChange: (subject: T, now: number) => number | null,
  checkedAt: number,
): string {
  const subscribe = useCallback(
    (change: () => void) => {
      let timer = 0;
      const arm = () => {
        const next = nextChange(subject, Date.now());
        if (next === null) return;
        // A timeout cannot wait longer than about 24 days; it re-arms.
        timer = window.setTimeout(
          () => {
            change();
            arm();
          },
          Math.min(next - Date.now() + 50, 2 ** 31 - 1),
        );
      };
      arm();
      const minute = window.setInterval(change, 60_000);
      document.addEventListener("visibilitychange", change);
      return () => {
        window.clearTimeout(timer);
        window.clearInterval(minute);
        document.removeEventListener("visibilitychange", change);
      };
    },
    [subject, nextChange],
  );
  return useSyncExternalStore(
    subscribe,
    () => stateAt(subject, Date.now()),
    () => stateAt(subject, checkedAt),
  );
}
