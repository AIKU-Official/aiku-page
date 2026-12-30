import { useEffect, useLayoutEffect, useRef, useState } from "react";

/** How many sessions the table shows at once; a longer season scrolls. */
const SHOWN_ROWS = 7;

/**
 * How near an end counts as reached, in px. Zoomed browsers round scroll
 * positions, and stop up to a couple of px short of the end.
 */
const SLACK = 4;

/** The table's window, in px. */
type Frame = {
  /** Its height, or null when every row fits. */
  height: number | null;
  /** The heading row's height, which stays put. */
  head: number;
  /** Where it opens; the browser stops it at the ends. */
  start: number;
};

const blink = (row: Element | null | undefined) =>
  row?.animate({ opacity: [1, 0.35, 1] }, { duration: 600, easing: "ease-in-out" });

/**
 * Keeps a table to the height of SHOWN_ROWS of its rows and opens it with the
 * row marked `data-focus` in the middle, as far as the table's ends allow, or
 * on its first rows when none is. Rows are measured, again whenever the table
 * changes size. `hidden` says on which sides there is more to scroll to.
 */
export function useRowWindow(focus: string | undefined, marked: string | null) {
  const scroller = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLTableSectionElement>(null);
  const [frame, setFrame] = useState<Frame | null>(null);
  const [hidden, setHidden] = useState({ above: false, below: false, left: false, right: false });

  const look = () => {
    const box = scroller.current;
    if (!box) return;
    const found = {
      above: box.scrollTop > SLACK,
      below: box.scrollTop + box.clientHeight < box.scrollHeight - SLACK,
      left: box.scrollLeft > SLACK,
      right: box.scrollLeft + box.clientWidth < box.scrollWidth - SLACK,
    };
    setHidden((old) => (JSON.stringify(old) === JSON.stringify(found) ? old : found));
  };

  useLayoutEffect(() => {
    const rows = body.current;
    const box = scroller.current;
    if (!rows || !box) return;
    const measure = () => {
      const count = rows.rows.length;
      const all = rows.getBoundingClientRect();
      const corner = box.querySelector("thead th")!.getBoundingClientRect();
      const scrolls = count > SHOWN_ROWS;
      const shown = scrolls ? (all.height / count) * SHOWN_ROWS : all.height;
      const row = rows.querySelector("[data-focus]")?.getBoundingClientRect();
      const start = row ? row.top - all.top + row.height / 2 - shown / 2 : 0;
      const found: Frame = {
        height: scrolls ? corner.height + shown : null,
        // In whole px, so that the fade under it leaves its rule whole.
        head: Math.ceil(corner.height),
        // Near the end, further than it goes: the browser then stops at the very end, not a px short.
        start: start + shown >= all.height - SLACK ? all.height : Math.max(0, start),
      };
      setFrame((old) => (JSON.stringify(old) === JSON.stringify(found) ? old : found));
      look();
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(rows);
    observer.observe(box);
    return () => observer.disconnect();
  }, [focus]);

  useLayoutEffect(() => {
    if (!frame || !scroller.current) return;
    scroller.current.scrollTop = frame.start;
    look();
  }, [frame]);

  // Come to at one session: its row in the middle instead.
  useEffect(() => {
    const box = scroller.current;
    const row = marked ? body.current?.querySelector(`[id="${marked}"]`) : null;
    if (!row || !box || !frame) return;
    const at = row.getBoundingClientRect();
    const view = box.getBoundingClientRect();
    box.scrollTop += (at.top + at.bottom) / 2 - (view.top + frame.head + view.bottom) / 2;
    blink(row);
  }, [marked, frame]);

  /** Brings that row back to the middle, with a blink so it is found even when nothing moves. */
  const showFocus = () => {
    // The page is moved to the table, not to the row: that would also move the table and stop it short.
    scroller.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    if (frame) scroller.current?.scrollTo({ top: frame.start, behavior: "smooth" });
    blink(body.current?.querySelector("[data-focus]"));
  };

  return { scroller, body, frame, hidden, onScroll: look, showFocus };
}
