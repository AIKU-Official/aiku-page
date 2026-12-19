// Light and dark themes. The visitor picks 시스템 (follow the device), 라이트
// or 다크; the choice is kept in localStorage and the resolved theme is the
// `data-theme` attribute on <html>, which globals.css reads to swap the
// colour tokens. The inline script in the root layout sets it before the
// first paint, so a page never flashes the wrong theme.

export const THEME_CHOICES = ["system", "light", "dark"] as const;
export type ThemeChoice = (typeof THEME_CHOICES)[number];
export type Theme = Exclude<ThemeChoice, "system">;

export const THEME_LABELS: Record<ThemeChoice, string> = {
  system: "시스템",
  light: "라이트",
  dark: "다크",
};

export const THEME_STORAGE_KEY = "aiku-theme";
export const DARK_QUERY = "(prefers-color-scheme: dark)";

const isChoice = (value: unknown): value is ThemeChoice =>
  THEME_CHOICES.includes(value as ThemeChoice);

/** The stored choice; "system" when nothing (or nothing readable) is stored. */
export function readThemeChoice(): ThemeChoice {
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    return isChoice(stored) ? stored : "system";
  } catch {
    return "system";
  }
}

export const resolveTheme = (choice: ThemeChoice): Theme =>
  choice === "system" ? (window.matchMedia(DARK_QUERY).matches ? "dark" : "light") : choice;

/**
 * Puts the theme for `choice` on <html>. A change is applied in one step:
 * transitions are held for a frame, so controls with a colour transition do
 * not fade over after the rest of the page has switched.
 */
export function applyTheme(choice: ThemeChoice) {
  const root = document.documentElement;
  const theme = resolveTheme(choice);
  if (root.dataset.theme === theme) return;
  const hold = document.createElement("style");
  hold.textContent = "*,*::before,*::after{transition:none!important}";
  document.head.appendChild(hold);
  root.dataset.theme = theme;
  void document.body.offsetHeight; // restyle the page while transitions are off
  requestAnimationFrame(() => hold.remove());
}

const CHANGE_EVENT = "aiku-theme-change";

/** Stores and applies a new choice, and tells every switch on the page. */
export function setThemeChoice(choice: ThemeChoice) {
  try {
    if (choice === "system") window.localStorage.removeItem(THEME_STORAGE_KEY);
    else window.localStorage.setItem(THEME_STORAGE_KEY, choice);
  } catch {
    // Storage can be unavailable (private mode); the choice then lasts for this page.
  }
  applyTheme(choice);
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

/**
 * For useSyncExternalStore: calls back when the choice changes here or in
 * another tab, and re-applies the theme when the device switches while the
 * choice is "system".
 */
export function subscribeTheme(onChange: () => void) {
  const media = window.matchMedia(DARK_QUERY);
  const onMedia = () => {
    if (readThemeChoice() === "system") applyTheme("system");
    onChange();
  };
  const onStorage = (event: StorageEvent) => {
    if (event.key !== THEME_STORAGE_KEY && event.key !== null) return;
    applyTheme(readThemeChoice());
    onChange();
  };
  media.addEventListener("change", onMedia);
  window.addEventListener("storage", onStorage);
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => {
    media.removeEventListener("change", onMedia);
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
}

/** Runs in <head> before the page paints: the same rule as `applyTheme(readThemeChoice())`. */
export const themeScript = `(function(){var c;try{c=localStorage.getItem(${JSON.stringify(
  THEME_STORAGE_KEY,
)})}catch(e){}if(c!=="light"&&c!=="dark")c=matchMedia(${JSON.stringify(
  DARK_QUERY,
)}).matches?"dark":"light";document.documentElement.dataset.theme=c})()`;
