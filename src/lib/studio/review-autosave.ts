"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { currentAccessToken } from "@/lib/auth/signed-in-data";
import { resumeReview, type ReviewDraft, type ReviewSnapshot } from "@/lib/studio/session-page";

// Saves a review while it is written, as the Notion review table did: a save
// goes out a second after typing stops, and every few seconds while it goes
// on, to POST /api/session-review. Each keystroke is also kept on this device,
// so a dropped connection, a closed tab or a crash loses nothing: the next
// visit picks up from what was kept (resumeReview), and a failed save is tried
// again until the connection is back.

/** After the last keystroke. */
const PAUSE_MS = 1000;
/** The longest a change waits while typing goes on. */
const STEADY_MS = 3000;
/** Waits between tries while saves fail on the network. */
const RETRY_MS = [2000, 4000, 8000, 15000];

export type ReviewSaveState =
  /** Everything is saved; `at` is the last save (null: nothing written yet). */
  | { kind: "saved"; at: string | null }
  /** A change is on its way. */
  | { kind: "saving" }
  /** Saves fail on the network; the text is kept here and tried again. */
  | { kind: "offline" }
  /** Signed out meanwhile; kept here until they sign in again. */
  | { kind: "signedOut" }
  /** Another tab or device saved since this text was written on it. */
  | { kind: "conflict"; theirs: ReviewSnapshot }
  | { kind: "error"; message: string };

/** How long a change waits: a pause after typing, but never past the steady interval. */
const nextWait = (lastSent: number) =>
  Math.max(0, Math.min(PAUSE_MS, lastSent + STEADY_MS - Date.now()));

/** Kept per review: of a talk, or of the whole session ("session"). */
const draftKey = (sessionId: string, talkId: string | null, memberId: string) =>
  `aiku-review:${sessionId}:${talkId ?? "session"}:${memberId}`;

function readDraft(key: string): ReviewDraft | null {
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(key) ?? "null");
    const draft = value as Partial<ReviewDraft> | null;
    return typeof draft?.body === "string" && typeof draft.revision === "number"
      ? { body: draft.body, revision: draft.revision }
      : null;
  } catch {
    return null;
  }
}

function writeDraft(key: string, draft: ReviewDraft | null) {
  try {
    if (draft) window.localStorage.setItem(key, JSON.stringify(draft));
    else window.localStorage.removeItem(key);
  } catch {
    // Storage can be blocked or full; saving to the server still works.
  }
}

/**
 * A review box's text and how its saving stands: one box per talk (`talkId`),
 * or the one of the whole session (null). `saved` is the review as the server
 * last had it. `resolve` answers a conflict: keep what the other
 * device saved, or save this text over it.
 */
export function useReviewAutosave({
  sessionId,
  talkId,
  memberId,
  saved: initial,
}: {
  sessionId: string;
  talkId: string | null;
  memberId: string;
  saved: ReviewSnapshot;
}) {
  const key = draftKey(sessionId, talkId, memberId);
  const [start] = useState(() => resumeReview(initial, readDraft(key)));
  const [text, setTextState] = useState(start.text);
  const [state, setState] = useState<ReviewSaveState>(() =>
    start.conflict
      ? { kind: "conflict", theirs: initial }
      : start.unsaved
        ? { kind: "saving" }
        : { kind: "saved", at: initial.savedAt },
  );

  const textRef = useRef(start.text);
  const saved = useRef({ body: initial.body, revision: initial.revision, at: initial.savedAt });
  const conflict = useRef(start.conflict);
  const inFlight = useRef(false);
  const lastSent = useRef(0);
  const failures = useRef(0);
  const timer = useRef<number | undefined>(undefined);
  // Kept for the last save as the page closes, which cannot wait for a fresh token.
  const token = useRef("");

  const send = useCallback(
    async function save(closing = false): Promise<void> {
      window.clearTimeout(timer.current);
      if (conflict.current || inFlight.current) return;
      const body = textRef.current;
      if (body === saved.current.body) {
        writeDraft(key, null);
        setState({ kind: "saved", at: saved.current.at });
        return;
      }
      inFlight.current = true;
      lastSent.current = Date.now();
      if (!closing) setState({ kind: "saving" });

      let retry = false;
      try {
        if (!closing || !token.current) token.current = await currentAccessToken();
        const response = await fetch("/api/session-review", {
          method: "POST",
          keepalive: closing,
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token.current}` },
          body: JSON.stringify({ sessionId, talkId, body, revision: saved.current.revision }),
        });
        const answer = (await response.json().catch(() => ({}))) as {
          revision?: number;
          savedAt?: string;
          current?: ReviewSnapshot;
          message?: string;
        };
        if (response.ok && answer.revision) {
          failures.current = 0;
          saved.current = { body, revision: answer.revision, at: answer.savedAt ?? null };
        } else if (response.status === 409 && answer.current) {
          const theirs = answer.current;
          if (theirs.body === body) {
            saved.current = { body, revision: theirs.revision, at: theirs.savedAt };
          } else {
            conflict.current = true;
            setState({ kind: "conflict", theirs });
          }
        } else if (response.status === 401) {
          setState({ kind: "signedOut" });
          return;
        } else if (response.status >= 500) {
          retry = true;
        } else {
          setState({ kind: "error", message: answer.message ?? "리뷰를 저장하지 못했습니다." });
          return;
        }
      } catch {
        // No answer: offline, or the connection dropped.
        retry = true;
      } finally {
        inFlight.current = false;
      }

      if (retry) {
        if (closing) return;
        setState({ kind: "offline" });
        const wait = RETRY_MS[Math.min(failures.current, RETRY_MS.length - 1)];
        failures.current += 1;
        timer.current = window.setTimeout(() => void save(), wait);
        return;
      }
      if (conflict.current) return;
      if (textRef.current === saved.current.body) {
        writeDraft(key, null);
        setState({ kind: "saved", at: saved.current.at });
      } else if (!closing) {
        // Typed on while it was being saved.
        timer.current = window.setTimeout(() => void save(), nextWait(lastSent.current));
      }
    },
    [key, sessionId, talkId],
  );

  const setText = useCallback(
    (value: string) => {
      textRef.current = value;
      setTextState(value);
      writeDraft(key, { body: value, revision: saved.current.revision });
      if (conflict.current) return;
      setState({ kind: "saving" });
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => void send(), nextWait(lastSent.current));
    },
    [key, send],
  );

  const resolve = useCallback(
    (choice: "theirs" | "mine", theirs: ReviewSnapshot) => {
      conflict.current = false;
      saved.current = { body: theirs.body, revision: theirs.revision, at: theirs.savedAt };
      if (choice === "theirs") {
        textRef.current = theirs.body;
        setTextState(theirs.body);
        writeDraft(key, null);
        setState({ kind: "saved", at: theirs.savedAt });
      } else {
        writeDraft(key, { body: textRef.current, revision: theirs.revision });
        void send();
      }
    },
    [key, send],
  );

  useEffect(() => {
    // Text kept on this device from before goes out at once.
    if (start.unsaved && !start.conflict) void send();
    const unsaved = () => textRef.current !== saved.current.body;
    // Leaving the page or the panel: the last change goes out without waiting.
    const flush = () => void (unsaved() && send(true));
    const onHide = () => document.visibilityState === "hidden" && flush();
    const onOnline = () => void (unsaved() && send());
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("online", onOnline);
    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("online", onOnline);
      window.clearTimeout(timer.current);
      flush();
    };
    // Once per review box.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { text, setText, state, resolve };
}
