import { useLayoutEffect, type RefObject } from "react";

/**
 * Eases an element that is as tall as its content from one height to the next, as
 * when what it shows has loaded, instead of jumping. While `paused` (it fills the
 * window) and where less motion is asked for, it changes at once, as it does when
 * the window itself is resized.
 */
export function useSmoothHeight(target: RefObject<HTMLElement | null>, paused: boolean) {
  useLayoutEffect(() => {
    const element = target.current;
    if (!element || paused || !("ResizeObserver" in window)) return;
    const measure = () => ({
      height: element.offsetHeight,
      window: `${window.innerWidth}x${window.innerHeight}`,
    });
    let last = measure();
    let running: Animation | null = null;
    const follow = () => {
      if (running) return;
      const before = last;
      last = measure();
      if (
        before.window !== last.window ||
        Math.abs(before.height - last.height) < 2 ||
        window.matchMedia("(prefers-reduced-motion: reduce)").matches
      )
        return;
      running = element.animate(
        [{ height: `${before.height}px` }, { height: `${last.height}px` }],
        { duration: 320, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
      );
      running.onfinish = () => {
        running = null;
        // What changed meanwhile.
        follow();
      };
    };
    const observer = new ResizeObserver(follow);
    observer.observe(element);
    return () => {
      observer.disconnect();
      if (running) running.onfinish = null;
      running?.cancel();
    };
  }, [target, paused]);
}
