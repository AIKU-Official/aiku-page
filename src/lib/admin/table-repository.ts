import "server-only";

import { publicEnv } from "@/lib/env.public";
import { serverEnv } from "@/lib/env.server";
import { ActionError } from "@/lib/result";
import { allRows } from "@/lib/supabase/all-rows";
import { Repository } from "@/lib/supabase/repository";

import { type OpenApiDefinition, readTable, type TableDescription } from "./schema-description";
import type { Row, RowOption, Schema } from "./schema-types";
import { LABEL_COLUMNS, OFF_CANVAS_TABLES } from "./table-policy";

/** The database's tables as they are, for the admin canvas: read for the root alone. */
export class TableRepository extends Repository {
  /** Every table of the canvas by name, with how many rows it has for its node. */
  async schema(): Promise<Schema> {
    const tables = await Promise.all(
      (await this.described()).map(async (table) => {
        const { count } = await this.db
          .from(table.name as never)
          .select("*", { count: "exact", head: true });
        return { ...table, rowCount: count ?? null };
      }),
    );
    return tables.sort((a, b) => a.name.localeCompare(b.name));
  }

  /** The rows of one table, for its panel. Tables holding secrets send none. */
  async rowsOf(name: string): Promise<Row[]> {
    return this.every(await this.known(name), "*");
  }

  /** Choices for a column that points at a table: the key there and a readable label. */
  async options(name: string, column: string): Promise<RowOption[]> {
    const table = await this.known(name);
    const label = LABEL_COLUMNS.find((candidate) =>
      table.columns.some((entry) => entry.name === candidate),
    );
    const columns = [...new Set([column, ...(label ? [label] : [])])].join(", ");
    return (await this.every(table, columns))
      .map((row) => ({
        value: row[column] ?? null,
        label: label ? String(row[label] ?? "") : String(row[column]),
      }))
      .sort((a, b) => a.label.localeCompare(b.label, "ko"));
  }

  /**
   * Reads the public schema from PostgREST's own description of it (tables,
   * columns, primary and foreign keys), so the canvas follows every migration
   * without a list to keep up to date.
   */
  private async described(): Promise<TableDescription[]> {
    const key = serverEnv().SUPABASE_SECRET_KEY;
    const response = await fetch(`${publicEnv.supabaseUrl}/rest/v1/`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
      cache: "no-store",
    });
    if (!response.ok) throw new Error(`Schema description failed: ${response.status}`);
    const { definitions } = (await response.json()) as {
      definitions: Record<string, OpenApiDefinition>;
    };
    return Object.entries(definitions)
      .filter(([name]) => !(OFF_CANVAS_TABLES as readonly string[]).includes(name))
      .map(([name, definition]) => readTable(name, definition));
  }

  /** A table of the canvas by a name that was sent, so that no other can be asked for. */
  private async known(name: string): Promise<TableDescription> {
    const table = (await this.described()).find((candidate) => candidate.name === name);
    if (!table) throw new ActionError("존재하지 않는 표입니다.");
    return table;
  }

  /** All rows of a table in the order of its key, or none where they hold secrets. */
  private async every(table: TableDescription, columns: string): Promise<Row[]> {
    if (table.rowsHidden) return [];
    const rows = await allRows((from, to) => {
      let query = this.db
        .from(table.name as never)
        .select(columns)
        .range(from, to);
      for (const key of table.primaryKey) query = query.order(key as never);
      return query;
    });
    return rows as unknown as Row[];
  }
}
