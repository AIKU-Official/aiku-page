import clsx from "clsx";

import { type DisplayRow, formatValue } from "@/lib/admin/changes";
import type { SchemaColumn } from "@/lib/admin/schema-types";

const STATE_TONES: Record<DisplayRow["state"], string> = {
  clean: "",
  new: "bg-green-50",
  edited: "bg-amber-100/40",
  deleted: "bg-danger-soft/70 text-muted line-through",
};

/** Rows of a table with what waits to change in them coloured; a press opens one. */
export function RowsTable({
  columns,
  rows,
  isOpen,
  onOpen,
}: {
  columns: SchemaColumn[];
  rows: DisplayRow[];
  isOpen: (entry: DisplayRow) => boolean;
  onOpen: (entry: DisplayRow) => void;
}) {
  return (
    <div className="overflow-x-auto rounded-control border border-line">
      <table className="w-full min-w-[36rem] border-collapse text-left text-small">
        <thead className="bg-surface-soft">
          <tr>
            {columns.map((column) => (
              <th
                key={column.name}
                className="px-3 py-2 font-mono text-label font-semibold whitespace-nowrap text-muted"
              >
                {column.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((entry, index) => (
            <tr
              key={index}
              onClick={() => onOpen(entry)}
              className={clsx(
                "cursor-pointer border-t border-soft-line transition-colors hover:bg-surface-soft",
                STATE_TONES[entry.state],
                isOpen(entry) && "outline-2 -outline-offset-2 outline-green-400",
              )}
            >
              {columns.map((column) => (
                <td
                  key={column.name}
                  className={clsx(
                    "max-w-56 truncate px-3 py-2 align-top",
                    entry.edited.has(column.name) &&
                      entry.state === "edited" &&
                      "font-semibold text-amber-800",
                  )}
                >
                  {formatValue(entry.row[column.name]) || (
                    <span className="text-line-strong">—</span>
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
