import { describe, expect, it } from "vitest";

import { fitted, gridStep, MAX_SCALE, zoomedAt } from "./canvas-view";

describe("zoomedAt", () => {
  const view = { x: 40, y: -20, scale: 1 };
  /** What part of the canvas lies under a point of the stage. */
  const under = (at: { x: number; y: number }, { x, y, scale }: typeof view) => [
    (at.x - x) / scale,
    (at.y - y) / scale,
  ];

  it("keeps what is under the cursor where it is", () => {
    const at = { x: 300, y: 200 };
    expect(under(at, zoomedAt(view, 1.5, at))).toEqual(under(at, view));
  });

  it("stops at its limits", () => {
    expect(zoomedAt(view, 100, { x: 0, y: 0 }).scale).toBe(MAX_SCALE);
  });
});

describe("fitted", () => {
  const stage = { width: 1144, height: 744 };

  it("centres a box, never larger than it is", () => {
    expect(fitted({ x: 100, y: 0, width: 200, height: 100 }, stage)).toEqual({
      scale: 1,
      x: 372,
      y: 322,
    });
    expect(fitted({ x: 0, y: 0, width: 2000, height: 100 }, stage).scale).toBe(0.5);
  });

  it("starts from the corner when the whole would be too small to read", () => {
    expect(fitted({ x: 10, y: 20, width: 2000, height: 100 }, stage, 0.8)).toEqual({
      scale: 0.8,
      x: 28,
      y: 20,
    });
  });
});

describe("gridStep", () => {
  it("keeps the dots apart however far out", () => {
    expect(gridStep(1)).toBe(24);
    expect(gridStep(0.5)).toBe(24);
    expect(gridStep(0.2)).toBeCloseTo(19.2);
  });
});
