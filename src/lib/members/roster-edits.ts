import type { PositionTitle } from "./positions";

/**
 * What the roster's editors know apart from the forms, so that it can be tested:
 * the stored grades by name, the positions as the operations take them, and when
 * a grade must be pinned to stay.
 */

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

/** positions.set's `title` for each position. */
export const POSITION_CODES: Record<PositionTitle, string> = {
  회장: "president",
  부회장: "vice_president",
  기획부장: "planning",
  재정총무부장: "finance",
  대외협력부장: "external",
  홍보전략부장: "publicity",
  기술학술부장: "tech",
  기획부원: "planning_member",
  재정총무부원: "finance_member",
  대외협력부원: "external_member",
  홍보전략부원: "publicity_member",
  기술학술부원: "tech_member",
};

/** Rights a member holds apart from a position: the root's, or an officer's or the recruiting right given by access.set. */
export type GivenAccess = "root" | "president" | "tech" | "recruiting";
export const ACCESS_LABELS: Record<GivenAccess, string> = {
  root: "루트 권한",
  president: "회장단 권한",
  tech: "기술학술부장 권한",
  recruiting: "리크루팅 권한",
};

/** How many generations behind the newest a member is made OB, as the database's trigger does (members_apply_ob_rule). */
export const OB_AFTER_GENERATIONS = 2;

/**
 * Whether a grade chosen for someone has to be pinned to stay: members two or
 * more generations behind the newest are made OB unless pinned, 활동 OB aside.
 */
export const needsPin = (grade: string, generation: number, newest: number) =>
  (grade === "junior" || grade === "senior") && newest - generation >= OB_AFTER_GENERATIONS;

/** members.remove's plan for one member. */
export type RemovalPlan = {
  members: {
    deleted: { attendance: number; point_entries: number };
    kept_as_name: Record<string, number>;
  }[];
};

/** What goes with a member and what stays, for the question before the deletion. */
export function removalText({ members: [member] }: RemovalPlan): string {
  const { deleted, kept_as_name } = member;
  const records = [
    deleted.attendance ? `출결 ${deleted.attendance}건` : "",
    deleted.point_entries ? `활동 점수 ${deleted.point_entries}건` : "",
  ].filter(Boolean);
  const kept = Object.values(kept_as_name).reduce((sum, count) => sum + count, 0);
  return [
    `계정, 학번, 프로필, 직책${records.length ? `, ${records.join(", ")}` : ""}이 함께 삭제됩니다.`,
    kept ? `프로젝트, 발표, 소식, AIKUTHON 기록 ${kept}건에는 이름만 남습니다.` : "",
  ]
    .filter(Boolean)
    .join(" ");
}
