"use client";

import clsx from "clsx";
import type { ReactNode } from "react";

import { useOutOfSight } from "./use-out-of-sight";

/**
 * The bar of buttons under something long, which stays in sight at the bottom of
 * the screen or the panel. While it does, what passes under it blurs and fades out
 * above it; at its own place at the end there is nothing left to fade. Its parent is
 * `relative` and ends with it.
 */
export function StickyFooter({
  className,
  endClassName = "bottom-0",
  children,
}: {
  className?: string;
  /** Where the bar's own place ends, from the parent's bottom, when it reaches past it. */
  endClassName?: string;
  children: ReactNode;
}) {
  const [end, floating] = useOutOfSight();
  return (
    <>
      <div
        // A panel leaves the blur at its bottom to this bar.
        data-sticky-footer
        className={clsx(
          "sticky bg-surface before:pointer-events-none before:absolute before:inset-x-0 before:bottom-full before:h-16 before:bg-linear-to-t before:from-surface before:to-transparent before:mask-t-from-30% before:backdrop-blur-[3px] before:transition-opacity before:duration-200",
          !floating && "before:opacity-0",
          className,
        )}
      >
        {children}
      </div>
      <span
        ref={end}
        aria-hidden="true"
        className={clsx("pointer-events-none absolute left-0 size-px", endClassName)}
      />
    </>
  );
}
