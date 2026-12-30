import { type FocusEvent, type MouseEvent, useState } from "react";

import { useCursorPoint } from "./CursorTip";

/**
 * Which column of a chart is pointed at, and where the box about it goes. Each whole column
 * answers the pointer, a tap and the keyboard: spread `targetOf(index)` on its element, and
 * give `leave` to the box around the chart.
 */
export function useColumnPointer() {
  const { point, follow, hide } = useCursorPoint();
  const [at, setAt] = useState<number | null>(null);
  const leave = () => {
    setAt(null);
    hide();
  };
  const targetOf = (index: number) => {
    const show = (event: MouseEvent) => {
      setAt(index);
      follow(event);
    };
    return {
      tabIndex: 0,
      role: "img",
      onMouseEnter: show,
      onMouseMove: show,
      onClick: show,
      onFocus: (event: FocusEvent<HTMLElement>) => {
        if (!event.currentTarget.matches(":focus-visible")) return;
        const box = event.currentTarget.getBoundingClientRect();
        show({ clientX: box.left + box.width / 2, clientY: box.top } as MouseEvent);
      },
      onBlur: leave,
    };
  };
  return { at, point, leave, targetOf };
}
