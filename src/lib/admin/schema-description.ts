import type { ColumnKind, SchemaColumn, SchemaTable } from "./schema-types";
import { rowsHidden } from "./table-policy";

// PostgREST's own description of the database (OpenAPI), read into the tables the canvas draws.

type OpenApiProperty = { format?: string; type?: string; default?: unknown; description?: string };
export type OpenApiDefinition = {
  required?: string[];
  properties: Record<string, OpenApiProperty>;
};

function kindOf(property: OpenApiProperty): ColumnKind {
  const format = property.format ?? "";
  if (format.endsWith("[]") || property.type === "array") return "array";
  if (format === "uuid") return "uuid";
  if (format === "boolean" || property.type === "boolean") return "boolean";
  if (format === "date") return "date";
  if (format.startsWith("timestamp")) return "timestamp";
  if (format === "jsonb" || format === "json") return "json";
  if (property.type === "integer") return "integer";
  if (property.type === "number") return "number";
  return "text";
}

function readColumn(name: string, property: OpenApiProperty, listed: boolean): SchemaColumn {
  const note = property.description ?? "";
  const fk = /<fk table='([^']+)' column='([^']+)'\/>/.exec(note);
  const hasDefault = property.default !== undefined;
  return {
    name,
    kind: kindOf(property),
    format: property.format ?? property.type ?? "",
    required: listed && !hasDefault,
    hasDefault,
    nullable: !listed,
    primaryKey: note.includes("<pk/>"),
    references: fk ? { table: fk[1], column: fk[2] } : null,
  };
}

/** A table as it is described, before its rows are counted. */
export type TableDescription = Omit<SchemaTable, "rowCount">;

export function readTable(name: string, definition: OpenApiDefinition): TableDescription {
  const required = new Set(definition.required ?? []);
  const columns = Object.entries(definition.properties).map(([column, property]) =>
    readColumn(column, property, required.has(column)),
  );
  const primaryKey = columns.filter((column) => column.primaryKey).map((column) => column.name);
  return {
    name,
    // A view has no primary key in PostgREST's description.
    readOnly: primaryKey.length === 0,
    rowsHidden: rowsHidden(name),
    columns,
    primaryKey,
  };
}
