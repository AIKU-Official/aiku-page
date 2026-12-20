"use client";

import clsx from "clsx";
import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";

import { headerMenuPanelClassName, useDismiss } from "@/components/layout/header-menu";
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

function useThemeChoice(): ThemeChoice {
  // React's development remount resets <html> to the attributes it renders,
  // dropping the theme the inline script set; put it back before paint.
  useLayoutEffect(() => applyTheme(readThemeChoice()), []);
  return useSyncExternalStore(subscribeTheme, readThemeChoice, serverChoice);
}

/** Width of a header menu panel that holds the theme choices. */
export const themeMenuPanelClassName = "lg:w-60";

/**
 * 화면 테마: 시스템 / 라이트 / 다크 side by side, inside a header menu (the
 * account menu when signed in, the theme menu otherwise) and in the phone
 * menu. The selected one is neutral grey; choosing keeps the menu open so
 * the change can be seen.
 */
export function ThemeChoices({ className }: { className?: string }) {
  const choice = useThemeChoice();
  return (
    <div role="group" aria-label="화면 테마" className={clsx("grid gap-1.5", className)}>
      <span aria-hidden="true" className="px-1.5 text-label text-muted max-lg:px-3">
        화면 테마
      </span>
      <div className="grid grid-cols-3 gap-1 rounded-control border border-line p-1">
        {THEME_CHOICES.map((option) => {
          const Icon = ICONS[option];
          return (
            <button
              key={option}
              type="button"
              role="menuitemradio"
              aria-checked={option === choice}
              onClick={() => setThemeChoice(option)}
              className="inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-[6px] text-small font-medium text-body transition-colors hover:text-ink aria-checked:bg-surface-soft aria-checked:font-semibold aria-checked:text-ink max-lg:h-10 max-lg:text-[0.9375rem]"
            >
              <Icon className="size-3.5 shrink-0 max-lg:size-4" />
              {THEME_LABELS[option]}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * The theme menu for visitors who are not signed in (signed-in members find
 * the same choices in the account menu): on wide screens an icon of the
 * current choice opens it; in the phone menu the choices are listed directly.
 */
export function ThemeSwitch() {
  const choice = useThemeChoice();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  useDismiss(open, setOpen, rootRef);

  const Current = ICONS[choice];

  return (
    <div ref={rootRef} className="relative ml-1 max-lg:mt-3 max-lg:ml-0">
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
      <div
        role="menu"
        aria-label="화면 테마"
        className={clsx(headerMenuPanelClassName, themeMenuPanelClassName, !open && "lg:hidden")}
      >
        <ThemeChoices className="lg:p-1" />
      </div>
    </div>
  );
}
