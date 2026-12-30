import type { AttendanceStatus } from "@/lib/activity/calendar";
import { parseSeasonName } from "@/lib/seasons/name";

// One session's attendance sheet, as the page shows and edits it. Pure, safe to
// import from client code; who is on a sheet is the database's to say
// (ops.attendance_sheet).

/** In the order they are chosen and counted. */
export const STATUSES = [
  "present",
  "late",
  "excused_late",
  "absent",
  "excused_absent",
] as const satisfies readonly AttendanceStatus[];

/** What can be entered before the day. */
export const EXCUSES = [
  "excused_late",
  "excused_absent",
] as const satisfies readonly AttendanceStatus[];

/** `status` null: on the sheet, not marked. */
export type Mark = { status: AttendanceStatus | null; reason: string };
/** Member id → mark, for everyone on the sheet. */
export type Marks = Record<string, Mark>;

export type SheetMember = { id: string; name: string; generation: number };

export type Sheet = {
  session: string;
  /** Somebody is marked present: the roll was called and saved. */
  taken: boolean;
  members: SheetMember[];
  marks: Marks;
};

/** What a save answers. `conflict`: somebody else saved this sheet meanwhile; nothing was written and `sheet` is theirs. */
export type SaveAnswer = { sheet: Sheet; conflict: boolean };

/** What each status costs, in points. */
export type Deductions = Partial<Record<AttendanceStatus, number>>;

/** A session attendance is taken for, in the page's picker. */
export type SheetSession = {
  id: string;
  /** What the page is headed: "Seminar 12회", or an event's own name. */
  label: string;
  /** The activity it belongs to: "Momentum", "Networking Day". */
  group: string;
  /** What it is within that, as the picker lists it: "Junior Momentum", "OT". */
  program: string;
  /** What it is called within that: "12회", or an event's own name. */
  name: string;
  /** session_kinds.code. */
  kind: string;
  /** Where its kind stands among the others (session_kinds.sort_order). */
  order: number;
  date: string;
  season: string;
  taken: boolean;
  /** Its day is still to come: only the excused can be entered. */
  ahead: boolean;
  /** Whether its season counts activity points, so that a sheet missed still has to be filled. */
  counts: boolean;
};

/**
 * The sessions the picker lists. One that is over without a roll is left out, or it
 * would open with everyone checked as if they had come; in a season that counts
 * points it stays, marked 미기록, so that a sheet missed on its day can be filled.
 */
export const listedSessions = (sessions: SheetSession[], today: string) =>
  sessions.filter((session) => session.taken || session.counts || session.date >= today);

/**
 * What a session is called on the page: a program's by its number ("Seminar 12회"),
 * an event by its own name, without a season in front ("26-2 OT"), which is chosen
 * beside it.
 */
export function sheetNames(
  program: string,
  number: number | null,
  title: string,
): Pick<SheetSession, "label" | "name"> {
  if (number) return { name: title, label: `${program} ${title}` };
  const [first, ...rest] = title.split(" ");
  const name = rest.length && parseSeasonName(first) ? rest.join(" ") : title;
  return { name, label: name };
}

/** What a season has sheets for, under the activity each belongs to, in the site's order. */
export function programsIn(sessions: SheetSession[], season: string) {
  const groups = new Map<string, Set<string>>();
  for (const session of sessions
    .filter((session) => session.season === season)
    .toSorted((a, b) => a.order - b.order)) {
    groups.set(session.group, (groups.get(session.group) ?? new Set()).add(session.program));
  }
  return [...groups].map(([group, programs]) => ({ group, programs: [...programs] }));
}

/** The latest session of a season, of the same program where the season has it. Newest first. */
export const latestIn = (sessions: SheetSession[], season: string, program: string) => {
  const inSeason = sessions.filter((session) => session.season === season);
  const listed = inSeason.filter((session) => session.program === program);
  const from = listed.length ? listed : inSeason;
  return from.find((session) => !session.ahead) ?? from[0];
};

/** The next sheet to fill: today's that is not taken yet, else the first of the coming day. */
export function upcomingOf(sessions: SheetSession[], today: string): SheetSession | undefined {
  const open = sessions.filter((session) => session.date >= today && !session.taken);
  const day = open.at(-1)?.date;
  return open.find((session) => session.date === day);
}

/**
 * The sheet the roll is called on: everyone came until unchecked, save what was
 * entered ahead. Before its day, only what was entered.
 */
export const openingMarks = (sheet: Sheet, ahead = false): Marks =>
  sheet.taken || ahead
    ? sheet.marks
    : Object.fromEntries(
        Object.entries(sheet.marks).map(([id, mark]) => [
          id,
          mark.status ? mark : { status: "present", reason: "" },
        ]),
      );

/**
 * One tap: came, or did not. Who had an excuse on the sheet gets it back rather than
 * 무단결석. Before the day: excused, or expected again.
 */
export function toggled(mark: Mark, saved: Mark, ahead = false): Mark {
  if (ahead) {
    if (mark.status) return { status: null, reason: "" };
    return saved.status ? saved : { status: "excused_absent", reason: "" };
  }
  if (mark.status !== "present") return { status: "present", reason: "" };
  return saved.status && saved.status !== "present" ? saved : { status: "absent", reason: "" };
}

const line = ([id, { status, reason }]: [string, Mark]) => `${id} ${status} ${reason.trim()}`;

/** The marks as one text, the same for the same sheet: to see whether it changed. */
export const signature = (marks: Marks): string =>
  Object.entries(marks)
    .filter(([, mark]) => mark.status)
    .map(line)
    .sort()
    .join("\n");

export const countOf = (marks: Marks, status: AttendanceStatus | null): number =>
  Object.values(marks).filter((mark) => mark.status === status).length;

/** The sheet as attendance.take's arguments: every list whole, so it replaces what was saved. */
export function takeArgs(session: string, marks: Marks) {
  const entries = Object.entries(marks);
  const lists = Object.fromEntries(
    STATUSES.map((status) => [
      status,
      entries.filter(([, mark]) => mark.status === status).map(([id]) => id),
    ]),
  );
  const reasons = entries
    .filter(([, { status, reason }]) => status && status !== "present" && reason.trim())
    .map(([id, { reason }]) => `${id}: ${reason.trim()}`);
  return { session, ...lists, reasons };
}

/** The session to open: today's that is not taken yet, else the latest. `sessions` newest first. */
export const sessionToOpen = (sessions: SheetSession[], today: string) =>
  sessions.find((session) => session.date === today && !session.taken) ??
  sessions.find((session) => !session.ahead) ??
  sessions[0];

/** The members in the order they are called, by joining generation, then name. */
export function byGeneration(members: SheetMember[]) {
  const groups = new Map<number, SheetMember[]>();
  const ordered = [...members].sort(
    (a, b) => a.generation - b.generation || a.name.localeCompare(b.name, "ko"),
  );
  for (const member of ordered) {
    groups.set(member.generation, [...(groups.get(member.generation) ?? []), member]);
  }
  return [...groups].map(([generation, people]) => ({ generation, people }));
}
