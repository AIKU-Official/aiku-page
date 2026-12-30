import { useLayoutEffect, useRef, useSyncExternalStore } from "react";

import { PHONE_QUERY } from "@/lib/ui/viewport";

/** Room before today when the timeline opens on it, so its mark is not under the fade. */
const TODAY_INSET = 24;
/**
 * In px. The lane names' column (`label`) is at least this wide and grows to fit the
 * longest name, so none is ever cut short. A day's column has room for "16회" or a
 * short title on one day. Smaller on phones, as everything is there.
 */
const SIZES = {
  desktop: { label: 140, day: 76, row: 56 },
  phone: { label: 88, day: 66, row: 46 },
};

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

  const size = phone ? SIZES.phone : SIZES.desktop;

  // Today is the first day in view on every screen, just clear of the fade beside the lane names;
  // what shows of the day before is only the end of its wash, under that fade.
  const showToday = (behavior: ScrollBehavior = "smooth") =>
    scroller.current?.scrollTo({ left: Math.max(0, today * size.day - TODAY_INSET), behavior });
  const scrollWeeks = (count: number) =>
    scroller.current?.scrollBy({ left: count * 7 * size.day, behavior: "smooth" });

  useLayoutEffect(() => {
    // On opening, and again if the days change width; the member scrolls from there.
    showToday("instant");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size.day]);

  return { scroller, size, showToday, scrollWeeks };
}
