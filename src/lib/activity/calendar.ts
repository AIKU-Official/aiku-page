// Pure helpers for the attendance calendar and the points semester. Safe to
// import from client code.

export type AttendanceStatus = "present" | "excused_late" | "late" | "absent" | "excused_absent";
/**
 * Every kind of entry on AIKU's calendar (session_kinds), by the program it belongs
 * to; their names and which take attendance are in the database.
 */
export type SessionKind =
  | "deepintodeep"
  | "juniormomentum"
  | "momentum"
  | "seminar"
  // Networking Day
  | "networkingday"
  | "ot"
  | "mt"
  | "hyskai"
  | "invitedtalk"
  | "homecoming"
  // AIKUTHON
  | "juniorthon"
  | "aikuthon"
  | "jointcontest"
  | "conference"
  // only on the calendar
  | "afterparty"
  | "academic"
  | "holiday"
  | "notice";

export const ATTENDANCE_LABELS: Record<AttendanceStatus, string> = {
  present: "출석",
  excused_late: "인정 지각",
  late: "무단지각",
  absent: "무단결석",
  excused_absent: "인정결석",
};

/** Each status's colour, on the member's own calendar and on the sheet. */
export const ATTENDANCE_TONES: Record<AttendanceStatus, string> = {
  present: "bg-attend-present",
  excused_late: "bg-attend-excused-late",
  late: "bg-attend-late",
  absent: "bg-attend-absent",
  excused_absent: "bg-attend-excused",
};

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];
const toDate = (iso: string) => new Date(`${iso}T00:00:00Z`);

/** "7월 30일 (목)". */
export function formatDay(iso: string): string {
  const date = toDate(iso);
  return `${date.getUTCMonth() + 1}월 ${date.getUTCDate()}일 (${WEEKDAYS[date.getUTCDay()]})`;
}

/** "+2", "-0.5", "0". */
export function formatPoints(points: number): string {
  const rounded = Math.round(points * 10) / 10;
  return rounded > 0 ? `+${rounded}` : String(rounded);
}
