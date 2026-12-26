"use client";

import { useRouter } from "next/navigation";
import { useCallback, useRef, useState, type RefObject } from "react";

import { isPhone } from "@/lib/ui/viewport";

/**
 * A card that unfolds into a CenterPeek (a project, a session). `openCard` opens
 * it; phones get the page at `href` instead, since a panel over a small screen is
 * just a page without an address. While `open` the card itself is hidden, as the
 * panel stands in for it; `size` is the card's when it was opened, for what the
 * panel shows only at its start. With no `href` there is no page, so the panel
 * opens on phones too, where it fills the screen.
 */
export function useCardPeek<T extends HTMLElement>(
  href: string | null,
): {
  card: RefObject<T | null>;
  open: boolean;
  size: { width: number; height: number } | null;
  origin: () => DOMRect | undefined;
  openCard: () => void;
  close: () => void;
} {
  const router = useRouter();
  const card = useRef<T>(null);
  const [open, setOpen] = useState(false);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const origin = useCallback(() => card.current?.getBoundingClientRect(), []);
  const close = useCallback(() => setOpen(false), []);
  const openCard = () => {
    if (href && isPhone()) {
      router.push(href);
      return;
    }
    const rect = origin();
    setSize(rect ? { width: rect.width, height: rect.height } : null);
    setOpen(true);
  };
  return { card, open, size, origin, openCard, close };
}
