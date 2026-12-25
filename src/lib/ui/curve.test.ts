import { describe, expect, it } from "vitest";

import { countTicks, smoothPath } from "./curve";

const points = [3, 11, 24, 24, 0, 41].map((y, index) => ({ x: index * 10, y }));
const heights = (path: string) =>
  [...path.matchAll(/,(-?[\d.]+)/g)].map((match) => Number(match[1]));

describe("smoothPath", () => {
  it("passes through every point and never beyond the two it joins", () => {
    const path = smoothPath(points);
    const [start, ...rest] = heights(path);
    expect(start).toBe(3);
    points.slice(1).forEach((point, index) => {
      const [first, second, end] = rest.slice(index * 3, index * 3 + 3);
      const low = Math.min(points[index].y, point.y);
      const high = Math.max(points[index].y, point.y);
      expect(end).toBe(point.y);
      for (const handle of [first, second]) {
        expect(handle).toBeGreaterThanOrEqual(low);
        expect(handle).toBeLessThanOrEqual(high);
      }
    });
  });

  it("gives two stretches that join into the same curve", () => {
    const [head, tail] = [smoothPath(points, 0, 3), smoothPath(points, 3)];
    expect(head + tail.slice(tail.indexOf("C"))).toBe(smoothPath(points));
  });
});

describe("countTicks", () => {
  it("rises in round whole numbers to the highest count or just over it", () => {
    expect(countTicks(0)).toEqual([0, 1]);
    expect(countTicks(1)).toEqual([0, 1]);
    expect(countTicks(9)).toEqual([0, 2, 4, 6, 8, 10]);
    expect(countTicks(41)).toEqual([0, 10, 20, 30, 40, 50]);
  });
});
