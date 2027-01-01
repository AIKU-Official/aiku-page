import type { SessionKind } from "@/lib/activity/calendar";
import type { NamedPerson } from "@/lib/members/types";
import type { SeasonDays } from "@/lib/seasons/types";

import type { ProgramSlug } from "./programs";

/** An entry of a member's calendar. */
export type StudioEvent = {
  /** The row it comes from (a session or an AIKUTHON). */
  id: string;
  /** An entry of the calendar itself (activity_sessions), not an AIKUTHON's own row. */
  session: boolean;
  /** ISO date. */
  date: string;
  /** Last day, for an entry over several days; null for one day. */
  until: string | null;
  /** "12회" for a numbered program session (the database keeps that form), else its name. */
  title: string;
  /** A remark on the session ("뒤풀이"), or null. */
  note: string | null;
  kind: SessionKind;
  /** The kind's name: "Seminar", "OT", "JUNIORTHON". */
  kindLabel: string;
  /** The program the kind belongs to (activity_programs.code), or null for the university's dates and
   * notices; applications to an AIKUTHON are a notice of the program aikuthon. */
  program: string | null;
  /**
   * The season it belongs to: a program session's run season ("26-2" for a
   * July Seminar), else the season of its date. For links to its season.
   */
  season: string;
};

/** A track a program run is held in (Momentum's CV, NLP, RL): its field tag, short label and full name. */
export type ProgramTrack = { id: string; label: string; name: string };

export type ProgramTalk = {
  id: string;
  title: string;
  keywords: string[];
  /** A Momentum talk's track, one of its session's `tracks`; null in a run without tracks. */
  track: ProgramTrack | null;
  speakers: NamedPerson[];
  /** Its slides and other files, PDFs in Storage, in order. */
  files: { id: string; path: string; name: string; bytes: number | null }[];
  /** The signed-in member gives this talk and may fill it in (see presentersWrite). */
  mine: boolean;
};

/**
 * A program's session with its talks, as the Dashboard shows it. The Server Actions
 * that read and change sessions all answer in this shape.
 */
export type ProgramSession = {
  id: string;
  date: string;
  until: string | null;
  /** "12회" for a program session (always numbered); a calendar entry's own title otherwise. */
  title: string;
  /** 12 for "12회"; null for an unnumbered session. */
  number: number | null;
  /** A remark on the session ("뒤풀이"), or null. */
  note: string | null;
  /** Its run's season, "26-여름" (a July Seminar is in 26-2). */
  season: string;
  /** That season's place in time; smaller is newer. */
  seasonOrder: number;
  /** Members write its page: presenters add and fill in their own talks (session_kinds.members_write). */
  membersWrite: boolean;
  /**
   * The tracks its run is held in, in their order (program_run_tracks), the
   * same for every session of the run; empty for a run without tracks, whose
   * talks then have none.
   */
  tracks: ProgramTrack[];
  talks: ProgramTalk[];
};

/** One thing a member has to do, about one session. */
export type Todo = {
  /** The session's id, kind and that kind's name. */
  session: string;
  kind: SessionKind;
  kind_label: string;
  number: number | null;
  /** "12회", or an event's name. */
  title: string;
  /** ISO date it is held. */
  date: string;
} & (
  | /** A coming talk of theirs (its id) without slides. */ { type: "slides"; talk: string }
  | /** A session or event of the coming seven days. */ { type: "session" }
);

/** The run a program's page opens on: its season (null when it has none yet), sessions and the next one's date. */
export type ProgramRun = { season: string | null; sessions: number; next: string | null };

/** What the Dashboard opens with, for one member. */
export type StudioHome = {
  /** The season today falls in, "26-2". */
  season: string;
  /** Every stored season with its days, for the calendar's corner. */
  seasons: SeasonDays[];
  /** From the start of the current season to the months the calendar reaches, in date order. */
  events: StudioEvent[];
  /** The programs this member's Dashboard shows (a junior or a senior sees only their own Momentum). */
  programs: ProgramSlug[];
  /**
   * Each of those programs in the season its page opens on, that of its next session or
   * else its last (Momentum runs in the breaks, so not always today's season).
   */
  runs: Partial<Record<ProgramSlug, ProgramRun>>;
  /** Projects of the current season. */
  projects: number;
  /** What the member has to do now, most pressing first. */
  todos: Todo[];
};
