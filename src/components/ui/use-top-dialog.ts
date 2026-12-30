import { type RefObject, useEffect, useRef } from "react";

import { useScrollLock } from "@/lib/ui/use-scroll-lock";

const FOCUSABLE =
  "a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex='-1'])";

/**
 * What a panel over the page does while it is open: the page behind stays put, the focus
 * starts on `first`, goes round inside `dialog` with Tab and returns, when the panel closes, to
 * what opened it, and Escape calls `leave`, unless another dialog is open over this one.
 */
export function useTopDialog(
  dialog: RefObject<HTMLElement | null>,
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

  const opener = useRef<Element | null>(null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" && event.key !== "Tab") return;
      // With a peek or a confirmation opened over this one, the key is theirs.
      const dialogs = document.querySelectorAll('[aria-modal="true"]');
      if (!dialog.current || dialogs[dialogs.length - 1] !== dialog.current) return;
      if (event.key === "Tab") {
        const next = pastTheEnd(dialog.current, event.shiftKey);
        if (!next) return;
        event.preventDefault();
        next.focus();
        return;
      }
      // Else the same press would also cancel the question that leaving may put up.
      event.preventDefault();
      latest.current();
    };
    window.addEventListener("keydown", onKeyDown);
    opener.current ??= document.activeElement;
    first.current?.focus({ preventScroll: true });
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      // Gone with the panel, the focus is nowhere; whoever took it since keeps it.
      const lost = !document.activeElement || document.activeElement === document.body;
      if (lost && opener.current instanceof HTMLElement && opener.current.isConnected)
        opener.current.focus({ preventScroll: true });
    };
  }, [dialog, first]);
}

/** Where Tab goes from the dialog's last control (Shift+Tab: its first), or from outside it; null elsewhere. */
function pastTheEnd(dialog: HTMLElement, back: boolean): HTMLElement | null {
  const all = [...dialog.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (element) => element.getClientRects().length > 0,
  );
  const [start, end] = back ? [all.at(-1), all[0]] : [all[0], all.at(-1)];
  const here = document.activeElement;
  return here === end || !dialog.contains(here) ? (start ?? null) : null;
}
