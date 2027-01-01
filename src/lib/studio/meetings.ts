import type { Step } from "@/lib/ops/steps";

/**
 * When the regular activities meet (session_kind_days): in the breaks (vacation) and in the
 * terms, as the public pages say it and the editor on /manage/seasons changes it. Safe to
 * import anywhere.
 */
export const WEEKDAYS = [
  { code: "monday", label: "월" },
  { code: "tuesday", label: "화" },
  { code: "wednesday", label: "수" },
  { code: "thursday", label: "목" },
  { code: "friday", label: "금" },
  { code: "saturday", label: "토" },
  { code: "sunday", label: "일" },
] as const;

export const PERIODS = [
  { period: "vacation", label: "방학" },
  { period: "term", label: "학기" },
] as const;
export type Period = (typeof PERIODS)[number]["period"];

/** The weekdays, 1 Monday to 7 Sunday and in order, and the hours: "19:00". */
export type Meeting = { days: readonly number[]; from: string; to: string };
/** One program through the year; a period it does not meet in is left out. */
export type ProgramMeetings = Partial<Record<Period, Meeting>>;
/** By the program's kind. */
export type Meetings = Record<string, ProgramMeetings>;

export function meetingsOf(
  rows: readonly {
    kind: string;
    in_vacation: boolean;
    weekday: number;
    starts_at: string;
    ends_at: string;
  }[],
): Meetings {
  const meetings: Meetings = {};
  for (const row of [...rows].sort((a, b) => a.weekday - b.weekday)) {
    const program = (meetings[row.kind] ??= {});
    const period = row.in_vacation ? "vacation" : "term";
    program[period] = {
      days: [...(program[period]?.days ?? []), row.weekday],
      from: row.starts_at.slice(0, 5),
      to: row.ends_at.slice(0, 5),
    };
  }
  return meetings;
}

const weekday = (day: number) => WEEKDAYS[day - 1].label;

/** "19:00–21:00"; a word joiner (U+2060) on either side of the dash keeps it on one line. */
export const meetingHours = ({ from, to }: Meeting) => `${from}\u2060–\u2060${to}`;

/** "화·목 16:00–18:00". */
export const meetingTime = (meeting: Meeting) =>
  `${meeting.days.map(weekday).join("·")} ${meetingHours(meeting)}`;

/** "매주 목요일", "매주 화요일과 목요일". */
export const meetingDays = ({ days }: Meeting) =>
  `매주 ${days.map((day) => `${weekday(day)}요일`).join("과 ")}`;

/** Said once where the breaks and the terms are alike, else of each: "방학 중 …, 학기 중 …". */
export function throughYear(program: ProgramMeetings = {}, say: (meeting: Meeting) => string) {
  const said = PERIODS.flatMap(({ period, label }) => {
    const meeting = program[period];
    return meeting ? [{ label, text: say(meeting) }] : [];
  });
  return new Set(said.map(({ text }) => text)).size > 1
    ? said.map(({ label, text }) => `${label} 중 ${text}`).join(", ")
    : (said[0]?.text ?? "");
}

/** Saving: one step for each program and period that changes. */
export const meetingSteps = (before: Meetings, after: Meetings): Step[] =>
  Object.entries(after).flatMap(([kind, program]) =>
    PERIODS.flatMap(({ period }) => {
      const was = before[kind]?.[period];
      const now = program[period];
      const days = [...(now?.days ?? [])].sort();
      if (!days.length && !was) return [];
      if (
        was &&
        now &&
        days.join() === was.days.join() &&
        now.from === was.from &&
        now.to === was.to
      )
        return [];
      return [
        {
          name: "schedule.meetings_set" as const,
          args: {
            kind,
            period,
            days: days.map((day) => WEEKDAYS[day - 1].code),
            ...(days.length && now ? { from: now.from, to: now.to } : {}),
          },
        },
      ];
    }),
  );
