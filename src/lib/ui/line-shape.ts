import { type CurvePoint, smoothPath } from "./curve";

/** A value on its line: where it stands in the box, in per cent from the top left, and in which column. */
export type LineDot = CurvePoint & { index: number; value: number };

/** What one line of a chart is drawn from; `area` is what lies under the whole of it. */
export type LineShape = {
  dots: LineDot[];
  solid: string | null;
  dashed: string | null;
  area: string;
};

/** The middle of a column across the box, in per cent. */
export const columnCentre = (index: number, columns: number) => ((index + 0.5) / columns) * 100;

/** How far down the box a value stands, in per cent, on a scale from `bottom` to `top`. */
export const depthOf = (value: number, bottom: number, top: number) =>
  100 - ((value - bottom) / (top - bottom)) * 100;

/**
 * A line through its values, one for each column and null where there is none: solid up to
 * the last column that is over (`over`, -1 when none is) and dashed after it, as more may
 * come there. Null when it has no value at all.
 */
export function lineShape(
  values: readonly (number | null)[],
  [bottom, top]: readonly [bottom: number, top: number],
  over: number,
): LineShape | null {
  const dots = values.flatMap((value, index) =>
    value === null
      ? []
      : [{ x: columnCentre(index, values.length), y: depthOf(value, bottom, top), index, value }],
  );
  if (!dots.length) return null;
  const end = dots.length - 1;
  const lastOver = dots.filter(({ index }) => index <= over).length - 1;
  return {
    dots,
    solid: lastOver > 0 ? smoothPath(dots, 0, lastOver) : null,
    dashed: lastOver < end ? smoothPath(dots, Math.max(0, lastOver), end) : null,
    area: `${smoothPath(dots)}V100H${dots[0].x}Z`,
  };
}
