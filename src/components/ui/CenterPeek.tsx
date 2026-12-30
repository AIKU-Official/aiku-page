"use client";

import clsx from "clsx";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import Link from "next/link";

import { CloseIcon, CollapseIcon, ExpandIcon } from "@/components/ui/icons";
import { type PeekBlend, PeekMotion, type PeekOrigin } from "@/components/ui/peek-motion";
import { useOutOfSight } from "@/components/ui/use-out-of-sight";
import { useSmoothHeight } from "@/components/ui/use-smooth-height";

const subscribeNothing = () => () => {};

const controlClassName =
  "inline-flex size-10 cursor-pointer items-center justify-center rounded-full bg-surface text-body shadow-(--shadow-floating) transition-colors hover:text-ink";

// Where the content is cut while there is more that way: it blurs and fades out there.
const edgeClassName =
  "pointer-events-none absolute inset-x-0 z-5 h-10 from-surface to-transparent backdrop-blur-[3px] transition-opacity duration-200";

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
  closing: closeNow = false,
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
  const entered = useRef(false);
  const closing = useRef(false);
  // Fills the window instead of floating in the middle of it.
  const [expanded, setExpanded] = useState(false);
  const mounted = useSyncExternalStore(
    subscribeNothing,
    () => true,
    () => false,
  );

  const [top, moreAbove] = useOutOfSight();
  const [bottom, moreBelow] = useOutOfSight();
  useSmoothHeight(panel, !mounted || expanded);

  const motion = () =>
    shell.current && panel.current && scroller.current
      ? new PeekMotion(
          {
            shell: shell.current,
            panel: panel.current,
            scroller: scroller.current,
            backdrop: backdrop.current,
            controls: controls.current,
          },
          origin,
          originRadius,
          blend,
        )
      : null;

  useLayoutEffect(() => {
    if (!mounted || entered.current) return;
    entered.current = true;
    motion()?.open();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once, when the portal mounts
  }, [mounted]);

  const close = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    const current = motion();
    if (current) current.close(onClose);
    else onClose();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- motion() reads refs, not state
  }, [onClose, origin, originRadius, blend]);

  useEffect(() => {
    if (alarm) motion()?.shake();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- motion() reads refs, not state
  }, [alarm]);

  useEffect(() => {
    if (closeNow) close();
  }, [closeNow, close]);

  const leave = () => {
    if (!hold?.()) close();
  };

  // The latest close for Escape, so the listener and the first focus are set up
  // once: a panel whose parent re-renders it (a form being typed in) must not
  // send the cursor back to its close button.
  const latestClose = useRef(leave);
  useEffect(() => {
    latestClose.current = leave;
  });

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      // With a peek or a confirmation opened over this one, Escape is theirs.
      const dialogs = document.querySelectorAll('[aria-modal="true"]');
      if (dialogs[dialogs.length - 1] !== panel.current) return;
      // Else the same press would also cancel the question `hold` puts up.
      event.preventDefault();
      latestClose.current();
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKeyDown);
    closeButton.current?.focus({ preventScroll: true });
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, []);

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
        {/* Beside the panel on wide screens, so they never cover the panel's own controls. */}
        <div
          ref={controls}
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
              onClick={() => setExpanded((value) => !value)}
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
            onClick={leave}
            aria-label="닫기"
            className={controlClassName}
          >
            <CloseIcon className="size-4" />
          </button>
        </div>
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
          <div
            aria-hidden="true"
            className={clsx(
              edgeClassName,
              "top-0 bg-linear-to-b mask-b-from-30%",
              !moreAbove && "opacity-0",
            )}
          />
          <div
            aria-hidden="true"
            className={clsx(
              edgeClassName,
              "bottom-0 bg-linear-to-t mask-t-from-30% group-has-data-sticky-footer/peek:hidden",
              !moreBelow && "opacity-0",
            )}
          />
        </div>
      </div>
    </div>,
    document.body,
  );
}
