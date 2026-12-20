// Shortcut labels as the device writes them: ⌘ on Apple devices, Ctrl elsewhere.
// Client only (reads the browser's platform).

export const isApple = () => /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent);

/** "⌘B" on a Mac, "Ctrl+B" elsewhere; `shift` adds ⇧ / Shift. */
export function shortcutLabel(key: string, { shift = false } = {}) {
  return isApple() ? `${shift ? "⇧" : ""}⌘${key}` : `Ctrl+${shift ? "Shift+" : ""}${key}`;
}
