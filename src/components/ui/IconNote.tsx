"use client";

import clsx from "clsx";
import type { ReactNode } from "react";

import { CursorTip, useCursorPoint } from "./CursorTip";

/** A small sign (a warning, a lock) that says what it means beside the cursor, on hover or a tap. */
export function IconNote({
  text,
  className,
  children,
}: {
  text: string;
  className?: string;
  /** The icon. */
  children: ReactNode;
}) {
  const { point, follow, hide } = useCursorPoint();
  return (
    <span
      role="img"
      aria-label={text}
      onMouseEnter={follow}
      onMouseMove={follow}
      onMouseLeave={hide}
      // A little room around the icon to hover.
      className={clsx("inline-flex p-1.5", className)}
    >
      {children}
      {point ? (
        <CursorTip point={point} className="text-small font-medium text-body">
          {text}
        </CursorTip>
      ) : null}
    </span>
  );
}
