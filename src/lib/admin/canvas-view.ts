import type { Point } from "./layout";

// Pan and zoom of the admin canvas, as arithmetic. Pure, safe to import anywhere.

/** Where the canvas's origin lies on the stage, and how large one of its units is there. */
export type View = { x: number; y: number; scale: number };

export const MIN_SCALE = 0.2;
export const MAX_SCALE = 2;
const clampScale = (scale: number) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));

/** Zoomed around a point of the stage, so that what is under the cursor stays there. */
export function zoomedAt(view: View, factor: number, at: Point): View {
  const scale = clampScale(view.scale * factor);
  return {
    scale,
    x: at.x - ((at.x - view.x) * scale) / view.scale,
    y: at.y - ((at.y - view.y) * scale) / view.scale,
  };
}

/** Room left around what is shown whole. */
const PADDING = 72;

/**
 * Shows a box of the canvas whole, centred on the stage, no larger than actual size.
 * With `minScale`, a box too big to read whole is shown from its top-left
 * corner at that scale instead.
 */
export function fitted(
  box: Point & { width: number; height: number },
  stage: { width: number; height: number },
  minScale = MIN_SCALE,
): View {
  const scale = clampScale(
    Math.min((stage.width - PADDING * 2) / box.width, (stage.height - PADDING * 2) / box.height, 1),
  );
  if (scale < minScale) {
    return {
      scale: minScale,
      x: PADDING / 2 - box.x * minScale,
      y: PADDING / 2 - box.y * minScale,
    };
  }
  return {
    scale,
    x: (stage.width - box.width * scale) / 2 - box.x * scale,
    y: (stage.height - box.height * scale) / 2 - box.y * scale,
  };
}

/** Grid spacing on screen: 24 canvas units, doubled while zoomed out so the dots stay apart. */
export function gridStep(scale: number) {
  let step = 24 * scale;
  while (step < 14) step *= 2;
  return step;
}
