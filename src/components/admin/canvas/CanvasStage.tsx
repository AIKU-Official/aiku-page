"use client";

import clsx from "clsx";
import { type ReactNode, type RefObject, useMemo, useState } from "react";

import { ExpandIcon, FitIcon, MinusIcon, PlusIcon } from "@/components/ui/icons";
import { gridStep, type View } from "@/lib/admin/canvas-view";
import { routeEdges } from "@/lib/admin/edge-path";
import type { Point } from "@/lib/admin/layout";
import type { Schema } from "@/lib/admin/schema-types";

import { TableNode } from "./TableNode";
import type { CanvasPointers } from "./use-canvas-pointers";
import type { CanvasNotice } from "./use-schema-changes";

/** Height of the canvas on the page: the window below the header, less a margin. */
export const STAGE_HEIGHT = "h-[calc(100dvh-var(--header-height)-5rem)] min-h-[32rem]";

/**
 * The canvas itself, on the page or large in a peek: the tables and the lines between them at
 * the view given, with the zoom buttons, what was last said, and the bar of changes
 * (`children`) floating over it.
 */
export function CanvasStage({
  canvas,
  large,
  schema,
  view,
  positions,
  pending,
  open,
  pointers,
  notice,
  onZoom,
  onFit,
  onEnlarge,
  children,
}: {
  canvas: RefObject<HTMLDivElement | null>;
  /** In the peek, which it fills. */
  large: boolean;
  schema: Schema;
  view: View;
  positions: Record<string, Point>;
  /** Changes waiting, by table. */
  pending: Record<string, number>;
  /** The table whose rows are open. */
  open: string | null;
  pointers: CanvasPointers;
  notice: CanvasNotice | null;
  onZoom: (factor: number) => void;
  onFit: () => void;
  onEnlarge: () => void;
  children: ReactNode;
}) {
  const [hovered, setHovered] = useState<string | null>(null);
  const edges = useMemo(() => routeEdges(schema, positions), [schema, positions]);

  return (
    <div
      className={clsx(
        "relative overflow-hidden bg-surface",
        large ? "h-[calc(100dvh-6rem)]" : "rounded-[20px] border border-line",
      )}
    >
      <div
        ref={canvas}
        onPointerDown={(event) => pointers.onPointerDown(event)}
        onPointerMove={pointers.onPointerMove}
        onPointerUp={pointers.onPointerUp}
        onPointerCancel={pointers.onPointerUp}
        aria-label="DB 스키마 캔버스"
        className={clsx(
          "relative w-full cursor-grab touch-none overflow-hidden active:cursor-grabbing",
          large ? "h-full" : STAGE_HEIGHT,
        )}
        style={{
          backgroundImage:
            "radial-gradient(circle, var(--color-line-strong) 1px, transparent 1.4px)",
          backgroundSize: `${gridStep(view.scale)}px ${gridStep(view.scale)}px`,
          backgroundPosition: `${view.x}px ${view.y}px`,
        }}
      >
        <div
          className="absolute top-0 left-0 origin-top-left"
          style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}
        >
          <svg
            className="pointer-events-none absolute top-0 left-0 overflow-visible"
            width="1"
            height="1"
            aria-hidden="true"
          >
            {edges.map((edge) => {
              const lit = hovered === edge.source || hovered === edge.target;
              return (
                <path
                  key={edge.id}
                  d={edge.d}
                  fill="none"
                  strokeWidth={lit ? 2 : 1.25}
                  className={lit ? "stroke-green-500" : "stroke-line-strong"}
                />
              );
            })}
          </svg>
          {schema.map((table) =>
            positions[table.name] ? (
              <TableNode
                key={table.name}
                table={table}
                position={positions[table.name]}
                pending={pending[table.name] ?? 0}
                highlighted={hovered === table.name || open === table.name}
                onHover={setHovered}
                onPointerDown={pointers.onPointerDown}
              />
            ) : null,
          )}
        </div>
      </div>

      <ZoomControls onZoom={onZoom} onFit={onFit} onEnlarge={large ? undefined : onEnlarge} />

      {children}

      {notice ? (
        <p
          role={notice.tone === "error" ? "alert" : "status"}
          className={clsx(
            "absolute top-6 left-1/2 max-w-[min(36rem,calc(100%-2rem))] -translate-x-1/2 rounded-control px-4 py-2.5 text-small shadow-(--shadow-menu)",
            notice.tone === "error" ? "bg-danger-soft text-danger" : "bg-surface text-body",
          )}
        >
          {notice.message}
        </p>
      ) : null}
    </div>
  );
}

/** Zoom controls, top right; the last opens the canvas large, where it is not already. */
function ZoomControls({
  onZoom,
  onFit,
  onEnlarge,
}: {
  onZoom: (factor: number) => void;
  onFit: () => void;
  onEnlarge?: () => void;
}) {
  return (
    <div className="absolute top-6 right-6 flex flex-col overflow-hidden rounded-control border border-line bg-surface shadow-(--shadow-menu)">
      {[
        { label: "확대", Icon: PlusIcon, onClick: () => onZoom(1.2) },
        { label: "축소", Icon: MinusIcon, onClick: () => onZoom(1 / 1.2) },
        { label: "전체 보기", Icon: FitIcon, onClick: onFit },
        ...(onEnlarge ? [{ label: "크게 보기", Icon: ExpandIcon, onClick: onEnlarge }] : []),
      ].map(({ label, Icon, onClick }) => (
        <button
          key={label}
          type="button"
          aria-label={label}
          title={label}
          onClick={onClick}
          className="inline-flex size-9 items-center justify-center text-body transition-colors not-last:border-b not-last:border-soft-line hover:bg-surface-soft hover:text-ink"
        >
          <Icon className="size-4" />
        </button>
      ))}
    </div>
  );
}
