"use client";

import clsx from "clsx";
import { useRef, useState } from "react";

import { LeaveGuard } from "@/components/edit/UnsavedDialog";
import { CenterPeek } from "@/components/ui/CenterPeek";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { countByTable, redo, undo } from "@/lib/admin/changes";
import { summarize } from "@/lib/admin/history";
import { bounds } from "@/lib/admin/layout";
import type { Schema } from "@/lib/admin/schema-types";

import { CanvasGuide } from "./CanvasGuide";
import { CanvasStage, STAGE_HEIGHT } from "./CanvasStage";
import { ChangeToolbar } from "./ChangeToolbar";
import { TablePeek } from "./TablePeek";
import { useCanvasPointers } from "./use-canvas-pointers";
import { useCanvasView } from "./use-canvas-view";
import { useNodePositions } from "./use-node-positions";
import { useSchemaChanges } from "./use-schema-changes";

/**
 * The admin page: the whole database drawn like a schema diagram on an
 * unbounded canvas. Tables are nodes, foreign keys are edges; a node opens
 * its rows to add, edit or delete. Changes wait here until "DB 업데이트",
 * which applies them all in one transaction; undo, redo and 취소 work on the
 * waiting changes.
 */
export function SchemaCanvas({ schema }: { schema: Schema }) {
  const canvas = useRef<HTMLDivElement>(null);
  const canvasView = useCanvasView(canvas);
  const nodes = useNodePositions(schema, canvasView.fit);
  const { history, setHistory, rows, loadRows, busy, notice, commit, discard } = useSchemaChanges();

  const [open, setOpen] = useState<string | null>(null);
  const openTable = open ? schema.find((table) => table.name === open) : undefined;
  const pointers = useCanvasPointers(canvas, canvasView, nodes, (name) => {
    setOpen(name);
    if (!rows[name]?.ok) void loadRows(name);
  });

  // The canvas opened large in a centre peek, and the box it leaves on the page.
  const [full, setFull] = useState(false);
  const placeholder = useRef<HTMLDivElement>(null);
  // Which irreversible toolbar action is waiting for a yes.
  const [asking, setAsking] = useState<"commit" | "discard" | null>(null);
  const pendingCount = history.changes.length;

  const stage = (
    <CanvasStage
      canvas={canvas}
      large={full}
      schema={schema}
      view={canvasView.view}
      positions={nodes.positions}
      pending={countByTable(history.changes)}
      open={open}
      pointers={pointers}
      notice={notice}
      onZoom={canvasView.zoomBy}
      onFit={() => canvasView.fit(bounds(schema, nodes.positions))}
      onEnlarge={() => setFull(true)}
    >
      <ChangeToolbar
        pending={pendingCount}
        canUndo={history.past.length > 0}
        canRedo={history.future.length > 0}
        busy={busy}
        onUndo={() => setHistory(undo)}
        onRedo={() => setHistory(redo)}
        onDiscard={() => setAsking("discard")}
        onCommit={() => setAsking("commit")}
      />
    </CanvasStage>
  );

  return (
    <section className="site-container grid gap-6 py-10">
      <LeaveGuard unsaved={pendingCount > 0} />
      <CanvasGuide />
      {full ? (
        <>
          {/* Keeps the page in place while the canvas is open large. */}
          <div
            ref={placeholder}
            className={clsx("rounded-[20px] border border-line bg-surface-soft", STAGE_HEIGHT)}
          />
          <CenterPeek
            label="DB 스키마 캔버스 크게 보기"
            origin={() => placeholder.current?.getBoundingClientRect()}
            originRadius="20px"
            expandable={false}
            width="max-w-none"
            className="overflow-hidden p-0"
            onClose={() => setFull(false)}
          >
            {stage}
          </CenterPeek>
        </>
      ) : (
        stage
      )}
      {openTable ? (
        <TablePeek
          key={openTable.name}
          table={openTable}
          read={rows[openTable.name]}
          history={history}
          onHistory={setHistory}
          origin={() =>
            canvas.current
              ?.querySelector(`[data-node="${openTable.name}"]`)
              ?.getBoundingClientRect()
          }
          onClose={() => setOpen(null)}
        />
      ) : null}
      {asking === "commit" ? (
        <ConfirmDialog
          title="DB를 업데이트하시겠습니까?"
          confirmLabel={`${pendingCount}건 DB 업데이트`}
          onConfirm={() => {
            setAsking(null);
            void commit(open);
          }}
          onCancel={() => setAsking(null)}
        >
          <p>
            운영 데이터베이스와 사이트에 즉시 반영됩니다. 잘못 반영한 경우 이 페이지 하단의 변경
            기록에서 되돌릴 수 있습니다.
          </p>
          <p className="mt-2 font-mono text-label text-body">
            {summarize(
              history.changes.map((change) => ({ table_name: change.table, op: change.op })),
            )}
          </p>
        </ConfirmDialog>
      ) : null}
      {asking === "discard" ? (
        <ConfirmDialog
          title="변경 사항을 모두 취소하시겠습니까?"
          confirmLabel="모두 취소"
          tone="danger"
          onConfirm={() => {
            setAsking(null);
            discard();
          }}
          onCancel={() => setAsking(null)}
        >
          <p>아직 DB에 업데이트하지 않은 변경 {pendingCount}건이 삭제됩니다.</p>
        </ConfirmDialog>
      ) : null}
    </section>
  );
}
