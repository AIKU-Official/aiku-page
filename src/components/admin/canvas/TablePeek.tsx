"use client";

import clsx from "clsx";
import { useMemo, useState } from "react";

import { Pager } from "@/components/admin/Pager";
import { Button } from "@/components/ui/Button";
import { CenterPeek } from "@/components/ui/CenterPeek";
import { ErrorNotice } from "@/components/ui/ErrorNotice";
import { Loading } from "@/components/ui/Loading";
import { PlusIcon, SearchIcon } from "@/components/ui/icons";
import {
  addRow,
  deleteRow,
  displayRows,
  editRow,
  type ChangeHistory,
  type RowTarget,
} from "@/lib/admin/changes";
import { newRow } from "@/lib/admin/row-draft";
import { findRows, sameTarget } from "@/lib/admin/row-list";
import type { Row, SchemaTable } from "@/lib/admin/schema-types";
import { tableCaption } from "@/lib/admin/table-policy";
import type { ActionResult } from "@/lib/result";

import { RowEditor } from "./RowEditor";
import { RowsTable } from "./RowsTable";

const PAGE_SIZE = 50;

/** How many of a table's columns the list has room for; an open row shows them all. */
const COLUMNS_SHOWN = 6;

/**
 * A table's rows in a centre peek: search, add, and pick a row to edit or
 * delete. Nothing is written yet; every action becomes a pending change on
 * the canvas.
 */
export function TablePeek({
  table,
  read,
  history,
  onHistory,
  origin,
  onClose,
}: {
  table: SchemaTable;
  /** Its rows, or why they could not be read; undefined while loading. */
  read: ActionResult<Row[]> | undefined;
  history: ChangeHistory;
  onHistory: (next: ChangeHistory) => void;
  origin: () => DOMRect | null | undefined;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<RowTarget | null>(null);
  const editable = !table.readOnly && !table.rowsHidden;
  const rows = read?.ok ? read.data : undefined;

  const shown = useMemo(
    () => findRows(displayRows(table.name, rows ?? [], table.primaryKey, history.changes), query),
    [table, rows, history.changes, query],
  );
  const visible = shown.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
  const current = selected ? shown.find((entry) => sameTarget(selected, entry.target)) : undefined;

  const add = () => {
    const ref = crypto.randomUUID();
    onHistory(addRow(history, table.name, ref, newRow(table)));
    setSelected({ table: table.name, ref });
    setQuery("");
    setPage(0);
  };

  return (
    <CenterPeek
      label={`${table.name} 표`}
      origin={origin}
      originRadius="12px"
      onClose={onClose}
      blend="fade"
      expandable={false}
      tall
      // Widens when a row is open, so the editor gets its own room on the right
      // instead of squeezing the rows.
      width={current ? "max-w-[1440px]" : "max-w-[960px]"}
      className="p-8 max-lg:p-6 max-sm:p-4"
    >
      <div className="grid gap-5">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="font-mono text-heading text-ink">{table.name}</p>
            <p className="text-small text-muted">
              {tableCaption(table.name)}
              {rows ? ` · ${rows.length}행` : ""}
              {table.readOnly ? " · 다른 표에서 계산되는 보기이므로 수정할 수 없습니다" : ""}
            </p>
          </div>
          {editable ? (
            <Button variant="dark" size="sm" fullWidthOnMobile={false} onClick={add}>
              <PlusIcon className="size-4" />행 추가
            </Button>
          ) : null}
        </header>

        {table.rowsHidden ? (
          <p className="rounded-control bg-surface-soft px-4 py-6 text-center text-small text-muted">
            보안상 이 표의 데이터는 표시하지 않습니다. 구조만 캔버스에 표시됩니다.
          </p>
        ) : (
          <div
            className={clsx(
              "grid gap-5",
              current && "lg:grid-cols-[minmax(0,1fr)_minmax(20rem,26rem)]",
            )}
          >
            <section className="grid min-w-0 content-start gap-3">
              <label className="relative">
                <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
                <input
                  value={query}
                  onChange={(event) => {
                    setQuery(event.target.value);
                    setPage(0);
                  }}
                  placeholder="값으로 검색"
                  className="h-10 w-full rounded-control border border-line bg-surface pr-3 pl-9 text-small outline-none focus:border-line-strong"
                />
              </label>
              {read && !read.ok ? (
                <ErrorNotice>{read.message}</ErrorNotice>
              ) : rows === undefined ? (
                <Loading className="py-10 text-center text-small">행을 불러오는 중입니다…</Loading>
              ) : shown.length === 0 ? (
                <p className="py-10 text-center text-small text-muted">
                  {query ? "검색 결과가 없습니다." : "등록된 행이 없습니다."}
                </p>
              ) : (
                <RowsTable
                  columns={table.columns.slice(0, COLUMNS_SHOWN)}
                  rows={visible}
                  isOpen={(entry) => sameTarget(selected, entry.target)}
                  onOpen={(entry) => setSelected(entry.target)}
                />
              )}
              <Pager page={page} size={PAGE_SIZE} total={shown.length} onPage={setPage} />
            </section>

            {current ? (
              <RowEditor
                key={JSON.stringify(current.target)}
                table={table}
                entry={current}
                editable={editable}
                onSave={(patch) => onHistory(editRow(history, current.target, patch))}
                onDelete={() => {
                  onHistory(deleteRow(history, current.target));
                  if ("ref" in current.target) setSelected(null);
                }}
                onClose={() => setSelected(null)}
              />
            ) : null}
          </div>
        )}
      </div>
    </CenterPeek>
  );
}
