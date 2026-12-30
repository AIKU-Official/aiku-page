import { useLayoutEffect, useState } from "react";

import { bounds, initialLayout, type Point } from "@/lib/admin/layout";
import type { Schema } from "@/lib/admin/schema-types";

import type { CanvasView } from "./use-canvas-view";

// v4: the opening layout is now as square as the groups allow.
const LAYOUT_KEY = "aiku-admin-layout-v4";

/**
 * The first view shows the whole schema only if it is still readable at this
 * scale; otherwise it opens at this scale from the top-left corner.
 */
const OPENING_SCALE = 0.8;

/** Where each table stands on the canvas: as the admin left them in this browser, else as laid out. */
export function useNodePositions(schema: Schema, fit: CanvasView["fit"]) {
  const [positions, setPositions] = useState<Record<string, Point>>(() => initialLayout(schema));

  // Saved arrangement, if the admin moved nodes before.
  useLayoutEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(LAYOUT_KEY) ?? "{}") as Record<string, Point>;
      const merged = { ...initialLayout(schema), ...saved };
      // localStorage exists only in the browser, so the saved arrangement is applied after mount.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setPositions(merged);
      fit(bounds(schema, merged), OPENING_SCALE);
    } catch {
      fit(bounds(schema, initialLayout(schema)), OPENING_SCALE);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per schema; fit is recreated every render
  }, [schema]);

  return {
    positions,
    place: (name: string, at: Point) => setPositions((current) => ({ ...current, [name]: at })),
    /** Remembers the arrangement as it now is. */
    keep: () => {
      try {
        localStorage.setItem(LAYOUT_KEY, JSON.stringify(positions));
      } catch {
        // Private windows may refuse storage; the arrangement just is not kept.
      }
    },
  };
}

export type NodePositions = ReturnType<typeof useNodePositions>;
