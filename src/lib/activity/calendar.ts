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

/** Whether a kind's entries stand on the calendar by themselves: a 뒤풀이 is a remark on its session (비고) instead. */
export const standsAlone = (kind: string) => kind !== "afterparty";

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
