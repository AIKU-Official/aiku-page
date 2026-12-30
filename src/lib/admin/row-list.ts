import { type DisplayRow, formatValue, type RowTarget } from "./changes";

// The list of a table's rows on the canvas. Pure, safe to import anywhere.

/** The rows with what is looked for in any of their values; all of them when nothing is. */
export function findRows(rows: DisplayRow[], query: string): DisplayRow[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return rows;
  return rows.filter(({ row }) =>
    Object.values(row).some((value) => formatValue(value).toLowerCase().includes(needle)),
  );
}

export const sameTarget = (a: RowTarget | null, b: RowTarget): boolean =>
  a !== null && JSON.stringify(a) === JSON.stringify(b);
