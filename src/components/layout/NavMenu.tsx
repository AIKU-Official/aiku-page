"use client";

import clsx from "clsx";
import Link from "next/link";
import { useRef, useState } from "react";

import { useDismiss } from "@/components/ui/use-dismiss";
import { startTrail } from "@/lib/navigation/trail";
import type { NavGroup } from "@/lib/site";

import {
  headerMenuItemClassName,
  headerMenuPanelClassName,
  isCurrent,
  navItemClassName,
} from "./header-menu";

/**
 * A main menu item that opens a short list of pages (Momentum: Junior,
 * Senior). On wide screens the item is a button in the group's colour while
 * one of its pages or its list is open, with the list in a panel under it,
 * whose items take that colour too; in the phone menu the
 * pages are listed directly under their group's name, as the account menu's.
 */
export function NavMenu({
  group,
  pathname,
  onNavigate,
}: {
  group: NavGroup;
  pathname: string;
  onNavigate: () => void;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useDismiss(open, setOpen, root);
  const current = group.items.some((item) => isCurrent(pathname, item));

  return (
    <div ref={root} className={clsx("relative max-lg:grid max-lg:gap-1", group.accent)}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className={clsx(
          // While its list is open the button wears the group's colour, as when one of its pages is.
          navItemClassName({ current: current || open, accent: group.accent }),
          "cursor-pointer max-lg:hidden",
        )}
      >
        {group.label}
      </button>
      <p className="hidden px-3 pt-2 text-label text-muted max-lg:block">{group.label}</p>
      <div
        className={clsx(
          headerMenuPanelClassName,
          "lg:right-auto lg:left-0 lg:w-40",
          !open && "lg:hidden",
        )}
      >
        {group.items.map((item) => {
          const here = isCurrent(pathname, item);
          return (
            <Link
              key={item.href}
              href={item.href}
              prefetch={item.prefetch}
              aria-current={here ? "page" : undefined}
              onClick={() => {
                startTrail(item.href);
                setOpen(false);
                onNavigate();
              }}
              className={clsx(
                headerMenuItemClassName,
                here
                  ? "bg-green-100 font-semibold text-green-800"
                  : "text-body hover:bg-green-50 hover:text-green-800",
              )}
            >
              <span className="lg:hidden">{item.label}</span>
              <span className="max-lg:hidden">{item.short}</span>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
