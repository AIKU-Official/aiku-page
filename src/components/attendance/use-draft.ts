"use client";

import { useSyncExternalStore } from "react";

import type { Marks } from "@/lib/attendance/sheet";

/** Marks not saved yet, and the signature of the sheet they were made from. */
export type Draft = { base: string; marks: Marks };

// Kept for the tab by session, so that a reload, a look at another session or a
// phone that dropped the page does not lose a roll call half done. In memory too,
// for a browser that blocks storage.
const memory = new Map<string, Draft | null>();
const listeners = new Set<() => void>();
const keyOf = (session: string) => `aiku-attendance ${session}`;

function read(session: string): Draft | null {
  if (!memory.has(session)) {
    let draft: Draft | null = null;
    try {
      draft = JSON.parse(window.sessionStorage.getItem(keyOf(session)) ?? "null");
    } catch {
      // Blocked or unreadable: there is no draft.
    }
    memory.set(session, draft);
  }
  return memory.get(session) ?? null;
}

function write(session: string, draft: Draft | null) {
  memory.set(session, draft);
  try {
    if (draft) window.sessionStorage.setItem(keyOf(session), JSON.stringify(draft));
    else window.sessionStorage.removeItem(keyOf(session));
  } catch {
    // Blocked: memory keeps it while the page lives.
  }
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export function useDraft(session: string) {
  const draft = useSyncExternalStore(
    subscribe,
    () => read(session),
    () => null,
  );
  return [draft, (next: Draft | null) => write(session, next)] as const;
}
