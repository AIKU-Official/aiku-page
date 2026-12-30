import { useEffect, useState } from "react";

/**
 * Whether a mark put at the end of something that scrolls is out of sight, so that
 * there is more that way: for the blur where it is cut. Give `mark` to the mark as its ref.
 */
export function useOutOfSight(): [mark: (element: HTMLElement | null) => void, out: boolean] {
  const [element, setElement] = useState<HTMLElement | null>(null);
  const [out, setOut] = useState(false);
  useEffect(() => {
    if (!element) return;
    const seen = new IntersectionObserver(([entry]) => setOut(!entry.isIntersecting));
    seen.observe(element);
    return () => seen.disconnect();
  }, [element]);
  return [setElement, out];
}
