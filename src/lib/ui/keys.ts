// Whether shortcuts are held with ⌘ (Apple devices) or Ctrl. Client only (reads the browser's platform).

export const isApple = () => /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent);
