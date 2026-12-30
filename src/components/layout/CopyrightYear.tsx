"use client";

import { useSyncExternalStore } from "react";

import { todayInKorea } from "@/lib/studio/timeline";

const never = () => () => {};
const thisYear = () => todayInKorea().slice(0, 4);

/** The year now in Korea: a page built last year still says this one. `built` is the year it was built in. */
export function CopyrightYear({ built }: { built: string }) {
  return useSyncExternalStore(never, thisYear, () => built);
}
