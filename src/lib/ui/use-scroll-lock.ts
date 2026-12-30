import { useEffect } from "react";

/** How many hold the page still at the moment: panels open over one another each do. */
let locks = 0;
let before = "";

/**
 * Keeps the page behind from scrolling while something fills the screen over it. It is let
 * go when the last of them is gone, in whatever order they go.
 */
export function useScrollLock(locked: boolean) {
  useEffect(() => {
    if (!locked) return;
    if (locks++ === 0) {
      before = document.body.style.overflow;
      document.body.style.overflow = "hidden";
    }
    return () => {
      if (--locks === 0) document.body.style.overflow = before;
    };
  }, [locked]);
}
