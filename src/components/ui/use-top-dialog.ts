import { type RefObject, useEffect, useRef } from "react";

import { useScrollLock } from "@/lib/ui/use-scroll-lock";

/**
 * What a panel over the page does while it is open: the page behind stays put, the focus
 * starts on `first`, and Escape calls `leave`, unless another dialog is open over this one.
 */
export function useTopDialog(
  panel: RefObject<HTMLElement | null>,
  first: RefObject<HTMLElement | null>,
  leave: () => void,
) {
  useScrollLock(true);

  // The latest `leave` for Escape, so the listener and the first focus are set up
  // once: a panel whose parent re-renders it (a form being typed in) must not
  // send the cursor back to its close button.
  const latest = useRef(leave);
  useEffect(() => {
    latest.current = leave;
  });

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      // With a peek or a confirmation opened over this one, Escape is theirs.
      const dialogs = document.querySelectorAll('[aria-modal="true"]');
      if (dialogs[dialogs.length - 1] !== panel.current) return;
      // Else the same press would also cancel the question that leaving may put up.
      event.preventDefault();
      latest.current();
    };
    window.addEventListener("keydown", onKeyDown);
    first.current?.focus({ preventScroll: true });
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [panel, first]);
}
