// What members do on a program session's own page: presenters fill in their
// talks. Safe to import anywhere; the server checks the same rules.

import { addDays } from "@/lib/time/days";

/** A talk as its presenter fills it in. */
export const TALK_LIMITS = { title: 200, keyword: 40, keywords: 8 } as const;

/** A presenter keeps one PDF to a talk: another goes up once it is taken down. (Some older talks have more.) */
export const ONE_TALK_FILE =
  "발표자료는 하나만 업로드할 수 있습니다. 변경하려면 기존 파일을 먼저 삭제해 주세요.";

/** What decides whether presenters write a session's page. */
export type PageSession = {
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
