import type { SessionKind } from "@/lib/activity/calendar";

/**
 * The kinds of contest (aikuthons.kind): a regular edition, one for 주니어, and one held with
 * other societies. `session` is the kind of session each is on the calendar and the 출석부
 * (session_kinds.code), `label` its name, as session_kinds has it.
 */
export const AIKUTHON_KINDS = {
  edition: { session: "aikuthon", label: "AIKUTHON" },
  juniorthon: { session: "juniorthon", label: "JUNIORTHON" },
  joint: { session: "jointcontest", label: "협업 대회" },
} as const satisfies Record<string, { session: SessionKind; label: string }>;

/** What is done there (aikuthons.format). */
export const AIKUTHON_FORMATS = { datathon: "데이터톤", hackathon: "해커톤" } as const;
export type AikuthonFormat = keyof typeof AIKUTHON_FORMATS;

export type AikuthonKind = keyof typeof AIKUTHON_KINDS;

/** The column has a check constraint; the fallback only guards the type. */
export const toAikuthonKind = (value: string): AikuthonKind =>
  Object.hasOwn(AIKUTHON_KINDS, value) ? (value as AikuthonKind) : "edition";
