// What members do on a program session's own page: presenters fill in their
// talks and everyone writes a review. Safe to import anywhere; the server
// checks the same rules.

import { addDays } from "@/lib/studio/timeline";

/** Longest review, as the database allows (session_reviews_body_length). */
export const REVIEW_MAX_LENGTH = 10_000;

/** A talk as its presenter fills it in. */
export const TALK_LIMITS = { title: 200, keyword: 40, keywords: 8 } as const;

/** A presenter keeps one PDF to a talk: another goes up once it is taken down. (Some older talks have more.) */
export const ONE_TALK_FILE = "발표자료는 하나만 올릴 수 있습니다. 바꾸려면 먼저 내려 주세요.";

type PageSession = {
  /** ISO date it is held. */
  date: string;
  /** "12" of "12회"; program sessions are always numbered, so null only for other entries. */
  number: number | null;
  /** Its kind's pages are written by members (session_kinds.members_write). */
  membersWrite: boolean;
};

/** Presenters add and fill in their own talks on a numbered session of a kind members write (Seminar, Momentum). */
export const presentersWrite = (session: PageSession) =>
  session.membersWrite && session.number !== null;

/** How long after its day a session still takes a newly added talk (slides brought late). */
export const TALK_ADD_DAYS = 14;

/**
 * A presenter may add their talk to such a session until two weeks after its
 * day; older sessions keep their record, though a presenter still fills in a
 * talk they gave. `today` is the date in Korea.
 */
export const talksOpen = (session: PageSession, today: string) =>
  presentersWrite(session) && today <= addDays(session.date, TALK_ADD_DAYS);

/** Reviews are written on those sessions from their day on (`today` in Korea). */
export const reviewsOpen = (session: PageSession, today: string) =>
  presentersWrite(session) && session.date <= today;

/** A review as last saved: its text, how many saves made it, and when. */
export type ReviewSnapshot = { body: string; revision: number; savedAt: string | null };

/** A review not written yet. */
export const NO_REVIEW: ReviewSnapshot = { body: "", revision: 0, savedAt: null };

/**
 * A member's reviews of one session: one per talk, by talk id, and the one of
 * the whole session kept from Notion (where each member wrote one per session),
 * if they wrote it.
 */
export type MyReviews = { talks: Record<string, ReviewSnapshot>; session: ReviewSnapshot | null };

/** What this device kept while writing: the text and the saved revision it was written on. */
export type ReviewDraft = { body: string; revision: number };

/**
 * Where to pick up when the review box opens, from the saved review and what
 * this device kept. Text kept here that was written on the saved version is
 * work not saved yet; text written on an older version means another device
 * saved since, and the member chooses which to keep.
 */
export function resumeReview(
  saved: ReviewSnapshot,
  draft: ReviewDraft | null,
): { text: string; unsaved: boolean; conflict: boolean } {
  if (!draft || draft.body === saved.body) {
    return { text: saved.body, unsaved: false, conflict: false };
  }
  if (draft.revision >= saved.revision) {
    return { text: draft.body, unsaved: true, conflict: false };
  }
  return { text: draft.body, unsaved: true, conflict: true };
}
