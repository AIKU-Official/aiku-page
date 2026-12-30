import { type RefObject, useCallback, useEffect, useLayoutEffect, useRef } from "react";

import { type PeekBlend, PeekMotion, type PeekOrigin, type PeekParts } from "./peek-motion";

type PartRefs = { [Part in keyof PeekParts]: RefObject<HTMLElement | null> };

/**
 * Runs the one motion of centre peeks (PeekMotion) on a panel's parts: it opens once they
 * are `mounted`, shakes at each new count of `alarm`, and folds away when `close` is called
 * or `closing` turns true, once however often that is, and then calls `onClose`.
 */
export function usePeekMotion(
  parts: PartRefs,
  {
    mounted,
    origin,
    originRadius,
    blend,
    alarm,
    closing,
    onClose,
  }: {
    mounted: boolean;
    origin: PeekOrigin | undefined;
    originRadius: string;
    blend: PeekBlend;
    alarm: number;
    closing: boolean;
    onClose: () => void;
  },
) {
  const entered = useRef(false);
  const left = useRef(false);

  const motion = () => {
    const shell = parts.shell.current;
    const panel = parts.panel.current;
    const scroller = parts.scroller.current;
    if (!shell || !panel || !scroller) return null;
    return new PeekMotion(
      {
        shell,
        panel,
        scroller,
        backdrop: parts.backdrop.current,
        controls: parts.controls.current,
      },
      origin,
      originRadius,
      blend,
    );
  };

  useLayoutEffect(() => {
    if (!mounted || entered.current) return;
    entered.current = true;
    motion()?.open();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once, when the portal mounts
  }, [mounted]);

  const close = useCallback(() => {
    if (left.current) return;
    left.current = true;
    const current = motion();
    if (current) current.close(onClose);
    else onClose();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- motion() reads refs, not state
  }, [onClose, origin, originRadius, blend]);

  useEffect(() => {
    if (alarm) motion()?.shake();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- motion() reads refs, not state
  }, [alarm]);

  useEffect(() => {
    if (closing) close();
  }, [closing, close]);

  return close;
}
