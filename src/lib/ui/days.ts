/** A day, in milliseconds. */
export const DAY_MS = 86_400_000;

/** Days from one date to another (YYYY-MM-DD): 0 on the same day, negative when `to` is earlier. */
export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);
