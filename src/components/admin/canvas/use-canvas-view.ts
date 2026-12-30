import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";

import { fitted, type View, zoomedAt } from "@/lib/admin/canvas-view";

/**
 * Pan and zoom for an unbounded canvas. The wheel pans (as on a trackpad);
 * with Ctrl or ⌘, or a trackpad pinch, it zooms around the pointer. `viewRef`
 * is the latest view for handlers that run between renders.
 */
export function useCanvasView(container: RefObject<HTMLElement | null>) {
  const [view, setView] = useState<View>({ x: 0, y: 0, scale: 1 });
  const viewRef = useRef(view);
  useLayoutEffect(() => {
    viewRef.current = view;
  }, [view]);

  const zoomAt = (factor: number, clientX: number, clientY: number) => {
    const box = container.current?.getBoundingClientRect();
    if (!box) return;
    setView((current) =>
      zoomedAt(current, factor, { x: clientX - box.left, y: clientY - box.top }),
    );
  };

  // After every render, so that it follows the canvas from the page into its peek and back.
  useEffect(() => {
    const element = container.current;
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      if (event.ctrlKey || event.metaKey) {
        zoomAt(Math.exp(-event.deltaY * 0.01), event.clientX, event.clientY);
      } else {
        setView((current) => ({
          ...current,
          x: current.x - event.deltaX,
          y: current.y - event.deltaY,
        }));
      }
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  });

  /** Zooms by a step around the centre of the canvas, for the + and - buttons. */
  const zoomBy = (factor: number) => {
    const box = container.current?.getBoundingClientRect();
    if (box) zoomAt(factor, box.left + box.width / 2, box.top + box.height / 2);
  };

  /** Shows a box of the canvas whole; see `fitted`. */
  const fit = (box: Parameters<typeof fitted>[0], minScale?: number) => {
    const element = container.current;
    if (!element) return;
    setView(fitted(box, { width: element.clientWidth, height: element.clientHeight }, minScale));
  };

  return { view, viewRef, setView, zoomAt, zoomBy, fit };
}

export type CanvasView = ReturnType<typeof useCanvasView>;
