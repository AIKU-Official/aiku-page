"use client";

import clsx from "clsx";
import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";

import { MonitorIcon, MoonIcon, SunIcon } from "@/components/ui/icons";
import { useDismiss } from "@/components/ui/use-dismiss";
import {
  applyTheme,
  readThemeChoice,
  setThemeChoice,
  subscribeTheme,
  THEME_CHOICES,
  THEME_LABELS,
  type ThemeChoice,
} from "@/lib/ui/theme";

import { headerMenuPanelClassName } from "./header-menu";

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
 * 화면 테마: its label, then 시스템 / 라이트 / 다크 as icons in one track, a
 * light thumb sliding under the chosen one (each named for screen readers and
 * on hover). Inside a header menu (the account menu when signed in, the theme
 * menu otherwise) and in the phone menu; choosing keeps the menu open so the
 * change can be seen.
 */
export function ThemeChoices({ className }: { className?: string }) {
  const choice = useThemeChoice();
  const index = THEME_CHOICES.indexOf(choice);
  return (
    <div
      role="group"
      aria-label="화면 테마"
      className={clsx("flex items-center justify-between gap-3", className)}
    >
      <span
        aria-hidden="true"
        className="px-2 text-small font-medium text-body max-lg:px-3 max-lg:text-[0.9375rem]"
      >
        화면 테마
      </span>
      <div className="relative grid grid-cols-3 rounded-full bg-surface-soft p-0.5 ring-1 ring-line ring-inset">
        <span
          aria-hidden="true"
          className="absolute inset-y-0.5 left-0.5 w-[calc((100%-0.25rem)/3)] rounded-full bg-surface shadow-(--shadow-thumb) ring-1 ring-line/70 motion-safe:transition-transform motion-safe:duration-300 motion-safe:ease-[cubic-bezier(0.22,1,0.36,1)]"
          style={{ transform: `translateX(${Math.max(0, index) * 100}%)` }}
        />
        {THEME_CHOICES.map((option) => {
          const Icon = ICONS[option];
          return (
            <button
              key={option}
              type="button"
              role="menuitemradio"
              aria-checked={option === choice}
              aria-label={THEME_LABELS[option]}
              title={THEME_LABELS[option]}
              onClick={() => setThemeChoice(option)}
              className="relative inline-flex size-7 cursor-pointer items-center justify-center rounded-full text-muted transition-colors hover:text-ink aria-checked:text-ink max-lg:size-9"
            >
              <Icon className="size-3.5 max-lg:size-4" />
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
