type Page<Row> = PromiseLike<{ data: Row[] | null; error: { message: string } | null }>;

/** What one request answers at most (max_rows in supabase/config.toml, and in production). */
const PAGE = 1000;

/**
 * Every row of a query, page by page: the API cuts a longer answer off without a word.
 * The query needs an order that is the same each time, or rows are missed between pages.
 */
export async function allRows<Row>(read: (from: number, to: number) => Page<Row>): Promise<Row[]> {
  const rows: Row[] = [];
  for (;;) {
    const { data, error } = await read(rows.length, rows.length + PAGE - 1);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE) return rows;
  }
}
