export type CurvePoint = { x: number; y: number };

/**
 * A smooth line through the points (left to right) as an SVG path. It never
 * swings past a point (monotone cubic, Fritsch–Carlson), so a count drawn with
 * it does not dip below zero or rise over its real peak. `from` and `to` take a
 * stretch of the same curve, by the points' places in the list.
 */
export function smoothPath(
  points: readonly CurvePoint[],
  from = 0,
  to = points.length - 1,
): string {
  if (to < from || !points[from]) return "";
  const slopes = points
    .slice(1)
    .map((point, index) => (point.y - points[index].y) / (point.x - points[index].x));
  const tangents = points.map((_, index) => {
    const before = slopes[index - 1];
    const after = slopes[index];
    if (before === undefined) return after ?? 0;
    if (after === undefined) return before;
    // A peak, a valley or a flat stretch is level at its point.
    if (before * after <= 0) return 0;
    return (2 * before * after) / (before + after);
  });
  const round = (value: number) => Number(value.toFixed(3));
  let path = `M${round(points[from].x)},${round(points[from].y)}`;
  for (let index = from; index < to; index += 1) {
    const a = points[index];
    const b = points[index + 1];
    const third = (b.x - a.x) / 3;
    path += `C${round(a.x + third)},${round(a.y + tangents[index] * third)} ${round(b.x - third)},${round(b.y - tangents[index + 1] * third)} ${round(b.x)},${round(b.y)}`;
  }
  return path;
}

/** Round numbers from 0 up to at least `max`, a few of them, for the lines behind a chart of counts. */
export function countTicks(max: number, lines = 5): number[] {
  const least = Math.max(1, max) / lines;
  const power = 10 ** Math.floor(Math.log10(least));
  const step = Math.max(1, [1, 2, 5, 10].map((n) => n * power).find((n) => n >= least) ?? 1);
  return Array.from({ length: Math.ceil(Math.max(1, max) / step) + 1 }, (_, i) => i * step);
}
