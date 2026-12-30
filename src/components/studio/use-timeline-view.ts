import { useLayoutEffect, useRef, useSyncExternalStore } from "react";

import { PHONE_QUERY } from "@/lib/ui/viewport";

/** A day's column, in px: room for "16회" or a short title on one day. */
export const DAY_WIDTH = 76;
/** Room before today when the timeline opens on it, so its mark is not under the fade. */
const TODAY_INSET = 24;
// The lane names' column is at least this wide and grows to fit the longest
// name, so none is ever cut short. Narrower on phones, so more days fit.
const LABEL_WIDTH = 140;
const PHONE_LABEL_WIDTH = 96;

const subscribePhone = (change: () => void) => {
  const query = window.matchMedia(PHONE_QUERY);
  query.addEventListener("change", change);
  return () => query.removeEventListener("change", change);
};

/**
 * The part of the timeline in view: it opens with today (the day at `today` in
 * its days) first, comes back there with `showToday` and goes on by whole weeks.
 */
export function useTimelineView(today: number) {
  const scroller = useRef<HTMLDivElement>(null);
  const phone = useSyncExternalStore(
    subscribePhone,
    () => window.matchMedia(PHONE_QUERY).matches,
    () => false,
  );

  // Today is the first day in view on every screen, just clear of the fade beside the lane names;
  // what shows of the day before is only the end of its wash, under that fade.
  const showToday = (behavior: ScrollBehavior = "smooth") =>
    scroller.current?.scrollTo({ left: Math.max(0, today * DAY_WIDTH - TODAY_INSET), behavior });
  const scrollWeeks = (count: number) =>
    scroller.current?.scrollBy({ left: count * 7 * DAY_WIDTH, behavior: "smooth" });

  useLayoutEffect(() => {
    // Once, on opening; the member scrolls from there.
    showToday("instant");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { scroller, labelWidth: phone ? PHONE_LABEL_WIDTH : LABEL_WIDTH, showToday, scrollWeeks };
}
