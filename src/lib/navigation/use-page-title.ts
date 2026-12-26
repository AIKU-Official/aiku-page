"use client";

import { useLayoutEffect } from "react";

import { nameCurrentStep } from "./trail";

/**
 * Names a page for members once its content has loaded: the page itself is sent
 * to anyone, so its own title says nothing of what it holds. The tab and the next
 * page's back link take the name.
 *
 * A Server Action that sets a cookie makes Next.js render the page's own title
 * again, so the name is put back whenever that happens. A layout effect, so that it
 * lets go in the same step as the page leaves, before the next page's title is seen.
 */
export function usePageTitle(title: string) {
  useLayoutEffect(() => {
    const apply = () => {
      if (document.title !== title) document.title = title;
    };
    apply();
    nameCurrentStep(window.location.pathname);
    const observer = new MutationObserver(apply);
    observer.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => observer.disconnect();
  }, [title]);
}
