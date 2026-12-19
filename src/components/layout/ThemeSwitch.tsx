"use client";

import clsx from "clsx";
import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";

import {
  headerMenuItemClassName,
  headerMenuPanelClassName,
  useDismiss,
} from "@/components/layout/header-menu";
import { MonitorIcon, MoonIcon, SunIcon } from "@/components/ui/icons";
import {
  THEME_CHOICES,
  THEME_LABELS,
  applyTheme,
  readThemeChoice,
  setThemeChoice,
  subscribeTheme,
  type ThemeChoice,
} from "@/lib/ui/theme";

const ICONS: Record<ThemeChoice, typeof SunIcon> = {
  system: MonitorIcon,
  light: SunIcon,
  dark: MoonIcon,
};

const serverChoice = (): ThemeChoice => "system";

/**
 * 시스템 / 라이트 / 다크, in the header. Like the account menu: on wide
 * screens an icon of the current choice opens a small menu; in the phone menu
 * the three choices sit in a row. The selected one is neutral grey, like the
 * header's selected link.
 */
export function ThemeSwitch() {
  const choice = useSyncExternalStore(subscribeTheme, readThemeChoice, serverChoice);
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  useDismiss(open, setOpen, rootRef);

  // React's development remount resets <html> to the attributes it renders,
  // dropping the theme the inline script set; put it back before paint.
  useLayoutEffect(() => applyTheme(readThemeChoice()), []);

  const Current = ICONS[choice];

  return (
    <div ref={rootRef} className="relative ml-1 max-lg:mt-3 max-lg:ml-0 max-lg:grid max-lg:gap-2">
      <button
        type="button"
        aria-label={`화면 테마: ${THEME_LABELS[choice]}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="inline-flex size-9 items-center justify-center rounded-full text-body transition-colors hover:bg-surface-soft hover:text-ink aria-expanded:bg-surface-soft aria-expanded:text-ink max-lg:hidden"
      >
        <Current className="size-[1.125rem]" />
      </button>

      <span aria-hidden="true" className="hidden px-3 text-label text-muted max-lg:block">
        화면 테마
      </span>
      <div
        role="menu"
        aria-label="화면 테마"
        className={clsx(
          headerMenuPanelClassName,
          "max-lg:grid-cols-3 max-lg:rounded-control max-lg:border max-lg:border-line max-lg:p-1 lg:w-36",
          !open && "lg:hidden",
        )}
      >
        {THEME_CHOICES.map((option) => {
          const Icon = ICONS[option];
          return (
            <button
              key={option}
              type="button"
              role="menuitemradio"
              aria-checked={option === choice}
              onClick={() => {
                setThemeChoice(option);
                setOpen(false);
              }}
              className={clsx(
                headerMenuItemClassName,
                "cursor-pointer gap-2.5 text-body hover:bg-surface-soft hover:text-ink aria-checked:bg-surface-soft aria-checked:text-ink max-lg:justify-center max-lg:gap-2",
              )}
            >
              <Icon className="size-4 shrink-0" />
              {THEME_LABELS[option]}
            </button>
          );
        })}
      </div>
    </div>
  );
}
