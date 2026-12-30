"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

const subscribeToHash = (onChange: () => void) => {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
};

/**
 * What a list is narrowed to, kept in the address after "#", so that a link or the back button
 * finds the same choice. A choice made here wins until the address is changed from outside.
 */
export function useHashChoice<T>(
  read: (hash: string) => T,
  write: (choice: T) => string,
): [choice: T, choose: (next: T) => void] {
  const hash = useSyncExternalStore(
    subscribeToHash,
    () => window.location.hash,
    () => "",
  );
  // Boxed, so that a choice may itself be null.
  const [chosen, setChosen] = useState<{ value: T } | null>(null);
  useEffect(() => subscribeToHash(() => setChosen(null)), []);
  const choose = (next: T) => {
    setChosen({ value: next });
    window.history.replaceState(
      null,
      "",
      window.location.pathname + window.location.search + write(next),
    );
  };
  return [chosen ? chosen.value : read(hash), choose];
}
