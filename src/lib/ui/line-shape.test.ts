import { describe, expect, it } from "vitest";

import { lineShape } from "./line-shape";

const scale = [0, 10] as const;

describe("lineShape", () => {
  it("puts each value in the middle of its column, and leaves out where there is none", () => {
    expect(lineShape([10, null, 0, 5], scale, 3)?.dots).toEqual([
      { x: 12.5, y: 0, index: 0, value: 10 },
      { x: 62.5, y: 100, index: 2, value: 0 },
      { x: 87.5, y: 50, index: 3, value: 5 },
    ]);
    expect(lineShape([null, null], scale, 1)).toBeNull();
  });

  it("is solid up to the last column that is over and dashed from there", () => {
    const shape = lineShape([2, 4, 6], scale, 1);
    expect(shape?.solid?.startsWith("M16.667,80")).toBe(true);
    expect(shape?.dashed?.startsWith("M50,60")).toBe(true);
    expect(lineShape([2, 4, 6], scale, 2)?.dashed).toBeNull();
  });

  it("is dashed the whole way while nothing is over, and no line at all for one value", () => {
    const open = lineShape([2, 4], scale, -1);
    expect(open?.solid).toBeNull();
    expect(open?.dashed?.startsWith("M25,80")).toBe(true);
    expect(lineShape([2], scale, 0)).toMatchObject({ solid: null, dashed: null });
  });
});
