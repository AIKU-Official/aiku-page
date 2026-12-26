"use client";

import clsx from "clsx";
import { type RefObject, useEffect } from "react";

import type { NavItem } from "@/lib/site";

// The header's small menus (account, screen theme): on wide screens a button
// opens a panel under it; in the phone menu their items are listed directly.

/** The panel under the button on wide screens; a plain list in the phone menu. Its items stand a little apart. */
export const headerMenuPanelClassName =
  "grid gap-1 lg:absolute lg:top-[calc(100%+0.5rem)] lg:right-0 lg:w-44 lg:rounded-card lg:border lg:border-line lg:bg-surface lg:p-1.5 lg:shadow-[0_12px_32px_rgb(29_29_29/0.1)]";

/** One item in the panel or the phone list. */
export const headerMenuItemClassName =
  "flex h-10 w-full items-center rounded-control px-3 text-left text-[0.9375rem] font-medium transition-colors max-lg:h-12 max-lg:text-[1.0625rem]";

/** Closes an open menu (`setOpen(false)`) on a press outside `root` or on Escape. */
export function useDismiss(
  open: boolean,
  setOpen: (open: boolean) => void,
  root: RefObject<HTMLElement | null>,
) {
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, setOpen, root]);
}

const isActive = (pathname: string, href: string) =>
  pathname === href || pathname.startsWith(`${href}/`);

/** Whether a menu item's page is the one open. */
export const isCurrent = (pathname: string, item: NavItem) =>
  item.exact
    ? pathname === item.href
    : [item.href, ...(item.alsoActiveOn ?? [])].some((href) => isActive(pathname, href));

/**
 * A main menu item, a link or the button of a group: selected in neutral grey,
 * except a program's own item, which takes its colour.
 */
export const navItemClassName = ({
  current,
  accent,
  utility = false,
}: {
  current: boolean;
  accent?: string;
  utility?: boolean;
}) =>
  clsx(
    "inline-flex h-9 items-center rounded-full px-3.5 font-medium transition-[background-color,color] hover:bg-surface-soft hover:text-ink max-lg:h-12 max-lg:rounded-control max-lg:px-3 max-lg:text-[1.0625rem]",
    utility ? "text-small text-muted" : "text-[0.9375rem] text-body",
    accent,
    current &&
      (accent === undefined
        ? "bg-surface-soft font-semibold text-ink"
        : "bg-green-100 font-semibold text-green-800 hover:bg-green-100 hover:text-green-800"),
  );
