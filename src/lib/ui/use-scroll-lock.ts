import { useEffect } from "react";

/** Keeps the page behind from scrolling while something fills the screen over it. */
export function useScrollLock(locked: boolean) {
  useEffect(() => {
    if (!locked) return;
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = before;
    };
  }, [locked]);
}
