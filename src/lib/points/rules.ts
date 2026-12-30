/** A total at or under this in one period (two seasons) means 재이수. Safe to import anywhere. */
export const RETAKE_THRESHOLD = -5;

/** "+2", "-0.5", "0". */
export function formatPoints(points: number): string {
  const rounded = Math.round(points * 10) / 10;
  return rounded > 0 ? `+${rounded}` : String(rounded);
}
