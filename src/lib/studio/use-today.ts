import { useEffect, useState } from "react";

import { DAY_MS } from "@/lib/ui/days";

import { todayInKorea } from "./timeline";

/** Korea has kept UTC+9 without summer time since 1988, so its midnight is 15:00 UTC. */
const untilMidnight = (now: number) => DAY_MS - ((now + 9 * 3_600_000) % DAY_MS);

/**
 * Today in Korea, kept true while the page stays open: it turns over at
 * midnight, and again on coming back to a tab or a phone that slept through it.
 */
export function useToday(): string {
  const [today, setToday] = useState(() => todayInKorea());
  useEffect(() => {
    let timer: number | undefined;
    const check = () => {
      setToday(todayInKorea());
      window.clearTimeout(timer);
      timer = window.setTimeout(check, untilMidnight(Date.now()) + 50);
    };
    check();
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, []);
  return today;
}
