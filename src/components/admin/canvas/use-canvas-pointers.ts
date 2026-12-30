import { type PointerEvent, type RefObject, useRef } from "react";

import type { Point } from "@/lib/admin/layout";

import type { CanvasView } from "./use-canvas-view";
import type { NodePositions } from "./use-node-positions";

/** How far a press may stray and still be a tap. */
const CLICK_SLOP = 4;

type Drag = {
  /** The table being moved; null when it is the canvas. */
  node: string | null;
  startX: number;
  startY: number;
  /** Where the table, or the canvas, was. */
  origin: Point;
  moved: boolean;
};

/**
 * The presses on the canvas: drag the background to pan, drag a node to move it,
 * tap a node to open it, two fingers to pinch-zoom.
 */
export function useCanvasPointers(
  canvas: RefObject<HTMLElement | null>,
  { viewRef, setView, zoomAt }: CanvasView,
  { positions, place, keep }: NodePositions,
  onOpen: (name: string) => void,
) {
  const drag = useRef<Drag | null>(null);
  /** The fingers that are down. */
  const fingers = useRef(new Map<number, Point>());

  const onPointerDown = (event: PointerEvent<HTMLElement>, node: string | null = null) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    canvas.current?.setPointerCapture(event.pointerId);
    if (fingers.current.size > 1) {
      drag.current = null;
      return;
    }
    const { x, y } = viewRef.current;
    drag.current = {
      node,
      startX: event.clientX,
      startY: event.clientY,
      origin: node === null ? { x, y } : positions[node],
      moved: false,
    };
  };

  const onPointerMove = (event: PointerEvent<HTMLElement>) => {
    const points = fingers.current;
    if (points.has(event.pointerId) && points.size === 2) {
      const [a, b] = [...points.values()];
      const before = Math.hypot(a.x - b.x, a.y - b.y);
      points.set(event.pointerId, { x: event.clientX, y: event.clientY });
      const [c, d] = [...points.values()];
      const after = Math.hypot(c.x - d.x, c.y - d.y);
      if (before > 0) zoomAt(after / before, (c.x + d.x) / 2, (c.y + d.y) / 2);
      return;
    }
    if (points.has(event.pointerId))
      points.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const current = drag.current;
    if (!current) return;
    const dx = event.clientX - current.startX;
    const dy = event.clientY - current.startY;
    if (!current.moved && Math.hypot(dx, dy) < CLICK_SLOP) return;
    current.moved = true;
    const { node, origin } = current;
    if (node === null) {
      setView((view) => ({ ...view, x: origin.x + dx, y: origin.y + dy }));
    } else {
      const { scale } = viewRef.current;
      place(node, { x: origin.x + dx / scale, y: origin.y + dy / scale });
    }
  };

  const onPointerUp = (event: PointerEvent<HTMLElement>) => {
    fingers.current.delete(event.pointerId);
    const current = drag.current;
    drag.current = null;
    if (!current || current.node === null) return;
    if (current.moved) keep();
    else onOpen(current.node);
  };

  return { onPointerDown, onPointerMove, onPointerUp };
}

export type CanvasPointers = ReturnType<typeof useCanvasPointers>;
