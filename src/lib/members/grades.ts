// What a grade says: of whom attendance and points are kept. What a member may open
// is their right's to say (access/rights.ts). Safe to import anywhere.

/** Grades kept out of attendance and points: both kinds of OB. */
export const isOb = (grade: string | null | undefined) => grade === "ob" || grade === "active_ob";

/** Every grade the roster keeps. The public site shows both kinds of OB as OB. */
export const ROSTER_GRADES = ["junior", "senior", "active_ob", "ob"] as const;
export type RosterGrade = (typeof ROSTER_GRADES)[number];

export const ROSTER_GRADE_LABELS: Record<RosterGrade, string> = {
  junior: "주니어",
  senior: "시니어",
  active_ob: "활동 OB",
  ob: "OB",
};

export const rosterGradeLabel = (grade: string) =>
  ROSTER_GRADE_LABELS[grade as RosterGrade] ?? grade;

/** How many generations behind the newest a member becomes OB, by the database's rule (settled_grade). */
export const OB_AFTER_GENERATIONS = 2;

/**
 * Whether a grade chosen for someone has to be pinned to stay. By the same rule whoever is
 * one generation behind the newest is no longer 주니어 and from two on neither that nor
 * 시니어, unless pinned. The newest is the one whose season has started, not the last added.
 */
export const needsPin = (grade: string, generation: number, newest: number) =>
  (grade === "junior" && newest > generation) ||
  (grade === "senior" && newest - generation >= OB_AFTER_GENERATIONS);
