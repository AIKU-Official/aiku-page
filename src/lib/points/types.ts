import { type AttendanceStatus, type SessionKind } from "@/lib/activity/calendar";

export type ActivitySession = {
  /** ISO date. */
  date: string;
  title: string;
  kind: SessionKind;
  /** The kind's name (session_kinds.label). */
  kindLabel: string;
  status: AttendanceStatus;
  /** Why an excused late or absence was excused; "" when none was recorded. */
  reason: string;
};

export type PointEntry = {
  date: string | null;
  title: string;
  label: string;
  points: number;
  /** The point event it was given by hand with, which can be taken back; null for one worked out. */
  event: string | null;
};

/** One member's attendance and points for one semester. */
export type ActivitySemester = {
  /** The two seasons counted together, "26-여름 · 26-2". */
  semester: string;
  /**
   * The sessions shown on the calendar, in the order they were held. After-
   * parties are left off the calendar; their points still count.
   */
  sessions: ActivitySession[];
  entries: PointEntry[];
  total: number;
  /** At or below -5, the threshold for repeating the semester. */
  atRisk: boolean;
};

export type MyActivity = {
  /**
   * OB members (명예 and 활동 OB alike) are outside attendance and points: nothing is sent for them
   * and their profile has no attendance panel.
   */
  ob: boolean;
  /** This semester, and every other one the member has a record in, newest first. */
  semesters: ActivitySemester[];
};
