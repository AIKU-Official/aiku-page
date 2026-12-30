/**
 * When the regular activities meet, said once for the pages that explain the society
 * (Activity, Curriculum, Contact) and the Dashboard. Safe to import anywhere.
 */
type Meeting = { days: readonly string[]; from: string; to: string };

export const MEETINGS = {
  deepIntoDeep: { days: ["화", "목"], from: "16:00", to: "18:00" },
  seminar: { days: ["목"], from: "19:00", to: "21:00" },
  juniorMomentum: { days: ["화"], from: "19:00", to: "20:00" },
  /** In the vacation seasons and in the others. */
  seniorMomentumVacation: { days: ["목"], from: "17:00", to: "18:00" },
  seniorMomentum: { days: ["화"], from: "19:00", to: "20:00" },
} as const satisfies Record<string, Meeting>;

/** "19:00–21:00"; a word joiner (U+2060) on either side of the dash keeps it on one line. */
export const meetingHours = ({ from, to }: Meeting) => `${from}\u2060–\u2060${to}`;

/** "화·목 16:00–18:00". */
export const meetingTime = (meeting: Meeting) =>
  `${meeting.days.join("·")} ${meetingHours(meeting)}`;

/** "매주 목요일", "매주 화요일과 목요일". */
export const meetingDays = ({ days }: Meeting) =>
  `매주 ${days.map((day) => `${day}요일`).join("과 ")}`;
