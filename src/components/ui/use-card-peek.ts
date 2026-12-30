"use client";

import { useCallback, useRef, useState, type RefObject } from "react";

/**
 * A card that unfolds into a CenterPeek (a project, a member, a session), on every
 * screen size. While `open` the card itself is hidden, as the panel stands in for it;
 * `size` is the card's when it was opened, for what the panel shows only at its start.
 */
export function useCardPeek<T extends HTMLElement>(): {
  card: RefObject<T | null>;
  open: boolean;
  size: { width: number; height: number } | null;
  origin: () => DOMRect | undefined;
  openCard: () => void;
  close: () => void;
} {
  const card = useRef<T>(null);
  const [open, setOpen] = useState(false);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const origin = useCallback(() => card.current?.getBoundingClientRect(), []);
  const close = useCallback(() => setOpen(false), []);
  const openCard = () => {
    const rect = origin();
    setSize(rect ? { width: rect.width, height: rect.height } : null);
    setOpen(true);
  };
  return { card, open, size, origin, openCard, close };
}
