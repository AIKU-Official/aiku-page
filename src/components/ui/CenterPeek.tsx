"use client";

import clsx from "clsx";
import Link from "next/link";
import { type ReactNode, type RefObject, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { useMounted } from "@/lib/ui/use-mounted";

import { CloseIcon, CollapseIcon, ExpandIcon } from "./icons";
import type { PeekBlend, PeekOrigin } from "./peek-motion";
import { useOutOfSight } from "./use-out-of-sight";
import { usePeekMotion } from "./use-peek-motion";
import { useSmoothHeight } from "./use-smooth-height";
import { useTopDialog } from "./use-top-dialog";

const controlClassName =
  "inline-flex size-10 cursor-pointer items-center justify-center rounded-full bg-surface text-body shadow-(--shadow-floating) transition-colors hover:text-ink";

/**
 * A panel opened over the page, centred with the page blurred behind it; on
 * phones it fills the screen.
 *
 * With `origin` the panel starts exactly where that element is and at its
 * size, then unfolds to its own place, and folds back on close. When the
 * panel's top looks like the origin (same content, same padding), the element
 * appears to turn into the panel. Without an origin it fades and rises.
 *
 * `alarm` counts refused attempts (a form saved with fields left empty): each
 * new count rings the panel in red and shakes it, as a sign-in window does at
 * a wrong password. `closing` folds it away, as its close button does (a form
 * that saved).
 *
 * A panel is as tall as its content, up to a limit set by the window, past which
 * it scrolls inside, blurred at the edge it is cut by; it eases to its new height when its content arrives. Only a
 * `tall` one (a table or a schedule being worked on) keeps that limit as its height
 * whatever is in it.
 *
 * Rendered at the end of <body>, so a transformed ancestor cannot trap it.
 */
export function CenterPeek({
  label,
  onClose,
  origin,
  originRadius = "14px",
  expandHref,
  blend = "morph",
  expandable = true,
  width = "max-w-[1120px]",
  tall = false,
  alarm = 0,
  closing = false,
  hold,
  children,
  className,
}: {
  /** Accessible name of the dialog. */
  label: string;
  /** Called once the closing animation has finished. */
  onClose: () => void;
  /** Current rectangle of the element this panel opens from. */
  origin?: PeekOrigin;
  /** Corner radius of that element. */
  originRadius?: string;
  /** When set, the expand control opens this page instead of filling the window. */
  expandHref?: string;
  /**
   * How the panel meets its origin: "morph" when it takes the origin's place
   * (a card), "fade" when the origin stays visible (a button).
   */
  blend?: PeekBlend;
  /** False hides the full-screen control (a short panel gains nothing from it). */
  expandable?: boolean;
  /** Largest width of the floating panel, as a class; it stays centred. */
  width?: string;
  /** Always at the largest height, whatever is inside: for a table that is worked on. */
  tall?: boolean;
  /** Raised by one at each refused attempt; the panel shakes in red. */
  alarm?: number;
  /** True folds the panel away and then calls `onClose`. */
  closing?: boolean;
  /**
   * Asked when the reader closes the panel (Escape, the page behind it, its
   * button): true keeps it open, for a form that asks about unsaved changes.
   */
  hold?: () => boolean;
  children: ReactNode;
  /** Size, padding and surface of the panel. */
  className?: string;
}) {
  const backdrop = useRef<HTMLDivElement>(null);
  const shell = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const controls = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  // Fills the window instead of floating in the middle of it.
  const [expanded, setExpanded] = useState(false);
  const mounted = useMounted();

  const [top, moreAbove] = useOutOfSight();
  const [bottom, moreBelow] = useOutOfSight();
  useSmoothHeight(panel, !mounted || expanded);

  const close = usePeekMotion(
    { shell, panel, scroller, backdrop, controls },
    { mounted, origin, originRadius, blend, alarm, closing, onClose },
  );
  const leave = () => {
    if (!hold?.()) close();
  };
  useTopDialog(panel, closeButton, leave);

  if (!mounted) return null;

  return createPortal(
    <div
      className={clsx(
        "fixed inset-0 z-40 flex items-center justify-center max-sm:p-0",
        expanded ? "p-0" : "px-6 pt-16 pb-8",
      )}
      onClick={(event) => {
        if (event.target === event.currentTarget) leave();
      }}
    >
      {/* Its own layer, so the blur fades independently of the panel. */}
      <div
        ref={backdrop}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-scrim backdrop-blur-md"
      />
      {/* Moves; the shadow is a filter so that it follows the panel's clipped outline. */}
      <div
        ref={shell}
        className={clsx(
          // A panel whose width changes while open (e.g. a side editor opening) eases to it.
          "relative w-full will-change-transform motion-safe:transition-[max-width] motion-safe:duration-300 motion-safe:ease-out max-sm:drop-shadow-none",
          expanded ? "max-w-none" : clsx(width, "drop-shadow-(--shadow-dialog)"),
        )}
      >
        <PeekControls
          box={controls}
          closeButton={closeButton}
          expandHref={expandHref}
          expandable={expandable}
          expanded={expanded}
          onExpand={() => setExpanded((value) => !value)}
          onClose={leave}
        />
        {/* Clips, so that the scrollbar inside follows the round corners too. */}
        <div
          ref={panel}
          role="dialog"
          aria-modal="true"
          aria-label={label}
          className={clsx(
            "group/peek relative flex flex-col overflow-hidden bg-surface max-sm:h-dvh max-sm:max-h-none max-sm:rounded-none",
            expanded
              ? "h-dvh rounded-none"
              : clsx(
                  "rounded-[20px]",
                  // What has a page of its own can be read there, so it is kept lower.
                  expandHref
                    ? "max-h-[min(100dvh-6rem,60rem)] sm:min-h-[min(100dvh-6rem,20rem)]"
                    : "max-h-[calc(100dvh-6rem)]",
                  tall && "sm:h-[min(100dvh-6rem,60rem)]",
                ),
          )}
        >
          <div
            ref={scroller}
            className={clsx(
              "min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain rounded-[inherit]",
              className ?? "p-12 max-lg:p-8 max-sm:p-5 max-sm:pt-14",
            )}
          >
            <div ref={top} aria-hidden="true" />
            {children}
            <div ref={bottom} aria-hidden="true" />
          </div>
          <CutEdge at="top" shown={moreAbove} />
          <CutEdge at="bottom" shown={moreBelow} />
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** The round buttons beside a panel: to its page or the full screen, where it has either, and 닫기. */
function PeekControls({
  box,
  closeButton,
  expandHref,
  expandable,
  expanded,
  onExpand,
  onClose,
}: {
  box: RefObject<HTMLDivElement | null>;
  closeButton: RefObject<HTMLButtonElement | null>;
  expandHref: string | undefined;
  expandable: boolean;
  expanded: boolean;
  onExpand: () => void;
  onClose: () => void;
}) {
  return (
    // Beside the panel on wide screens, so they never cover the panel's own controls.
    <div
      ref={box}
      className={clsx(
        "z-10 flex gap-2 max-sm:fixed max-sm:top-2 max-sm:right-2",
        expanded ? "fixed top-3 right-4" : "absolute -top-12 right-0",
      )}
    >
      {expandHref ? (
        <Link
          href={expandHref}
          aria-label="페이지로 열기"
          title="페이지로 열기"
          className={clsx(controlClassName, "max-sm:hidden")}
        >
          <ExpandIcon className="size-4" />
        </Link>
      ) : expandable ? (
        <button
          type="button"
          onClick={onExpand}
          aria-label={expanded ? "창 크기로 보기" : "전체 화면으로 보기"}
          aria-pressed={expanded}
          className={clsx(controlClassName, "max-sm:hidden")}
        >
          {expanded ? <CollapseIcon className="size-4" /> : <ExpandIcon className="size-4" />}
        </button>
      ) : null}
      <button
        ref={closeButton}
        type="button"
        onClick={onClose}
        aria-label="닫기"
        className={controlClassName}
      >
        <CloseIcon className="size-4" />
      </button>
    </div>
  );
}

const edgeClassNames = {
  top: "top-0 bg-linear-to-b mask-b-from-30%",
  // A bar that stays at the panel's bottom (StickyFooter) has a blur of its own.
  bottom: "bottom-0 bg-linear-to-t mask-t-from-30% group-has-data-sticky-footer/peek:hidden",
};

/** Where the content is cut while there is more that way: it blurs and fades out there. */
function CutEdge({ at, shown }: { at: "top" | "bottom"; shown: boolean }) {
  return (
    <div
      aria-hidden="true"
      className={clsx(
        "pointer-events-none absolute inset-x-0 z-5 h-10 from-surface to-transparent backdrop-blur-[3px] transition-opacity duration-200",
        edgeClassNames[at],
        !shown && "opacity-0",
      )}
    />
  );
}
