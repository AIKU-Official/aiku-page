/** How many characters of a stored date are known, by news.published_precision; all of them for a day. */
const PRECISION_LENGTH: Record<string, number> = { year: 4, month: 7 };

/** The part of a stored date that is known: "2024-01-01" known to the year is "2024". */
export const knownDate = (date: string | null, precision: string): string | null =>
  date?.slice(0, PRECISION_LENGTH[precision]) ?? null;

/** "2026-09-26" → "2026.09.26", "2026-09" → "2026.09"; other non-empty values are shown as-is. */
export function formatNewsDate(date: string | null | undefined): string {
  const value = String(date ?? "").trim();
  return /^\d{4}-\d{2}(-\d{2})?$/.test(value) ? value.replaceAll("-", ".") : value;
}
