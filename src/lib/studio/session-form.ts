import { changeSteps } from "@/lib/ops/args";
import type { Step } from "@/lib/ops/steps";
import { daysBetween } from "@/lib/time/days";

import { changedRows, type DraftRow, draftRows, NO_TRACK, withoutTalk } from "./schedule-draft";
import type { EditableSession, Schedule } from "./session-edits";

// What the editors of a session (SessionEditor) and of a season's whole schedule
// (ScheduleEditor) check and save, apart from the forms.

// One session -------------------------------------------------------------------------

/** What a new entry starts from: on a program's page its kind, the season shown and the next number and day. */
export type NewSession = {
  kind?: string;
  label?: string;
  season?: string;
  number?: number;
  date?: string;
};

export type SessionForm = {
  kind: string;
  title: string;
  number: string;
  date: string;
  until: string;
  /** How many weekly sessions to add at once; null for the one session. */
  weeks: string | null;
  /** Its presenters by track. */
  people: DraftRow["people"];
  note: string;
  /** The sessions after this one move by as many days. */
  following: boolean;
};

export const sessionForm = (session: EditableSession | null, start: NewSession): SessionForm => ({
  kind: session?.kind ?? start.kind ?? "",
  title: session && session.number === null ? session.title : "",
  number: String(session?.number ?? start.number ?? ""),
  date: session?.date ?? start.date ?? "",
  until: session?.until ?? "",
  weeks: null,
  people: {},
  note: session?.note ?? "",
  following: false,
});

/** How many weekly sessions are added at once, as sessions.add takes them. */
export const WEEKS = { min: 2, max: 52 };

/** Whether what was typed is a whole number, from `min` to `max`. */
const isWhole = (typed: string, min: number, max = Infinity) =>
  Number.isInteger(Number(typed)) && Number(typed) >= min && Number(typed) <= max;

/**
 * Why a form cannot be saved yet, or null. `numbered` as its kind is; `isNew` for one to be
 * added, which takes the next number where none is given.
 */
export function sessionProblem(
  { kind, title, number, date, until, weeks }: SessionForm,
  { numbered, isNew }: { numbered: boolean; isNew: boolean },
): string | null {
  if (!kind) return "종류를 선택해 주세요.";
  if (!numbered && !title.trim()) return "이름을 입력해 주세요.";
  if (!date) return "날짜를 선택해 주세요.";
  if (numbered && !(isNew && !number.trim()) && !isWhole(number, 1))
    return "회차는 1 이상의 정수로 입력해 주세요.";
  if (weeks !== null && !isWhole(weeks, WEEKS.min, WEEKS.max))
    return `추가할 회차 수는 ${WEEKS.min}에서 ${WEEKS.max} 사이의 정수로 입력해 주세요.`;
  if (!numbered && until && until <= date)
    return "종료일은 시작일 이후여야 합니다. 하루 일정인 경우 종료일을 생략해 주세요.";
  return null;
}

/** By how many days a session is moved. */
export const daysMoved = (session: EditableSession | null, form: SessionForm) =>
  session && form.date ? daysBetween(session.date, form.date) : 0;

/** What schedule.set is given for one session's presenters, when they are not as they were `before`. */
export function presenterRows(
  { number, date }: { number: number; date: string },
  before: DraftRow["people"],
  people: DraftRow["people"],
  tracks: string[],
) {
  const row = (who: DraftRow["people"]): DraftRow => ({
    number,
    date,
    note: "",
    people: who,
    gone: false,
  });
  return changedRows([row(before)], [row(people)], tracks);
}
type PresenterRow = ReturnType<typeof presenterRows>[number];

const noteOf = (form: SessionForm) => (form.note.trim() ? { note: form.note.trim() } : {});

/** Adds a session, or `weeks` of them from the number `first`; an entry without a number has a name instead. */
export const addSessions = (form: SessionForm, first: number | null): Step => ({
  name: "sessions.add",
  args: {
    kind: form.kind,
    ...(first !== null
      ? { from: form.date, weeks: Number(form.weeks ?? 1), start_number: first }
      : { dates: [form.date], title: form.title.trim() }),
    ...(first === null && form.until ? { ends_on: form.until } : {}),
    ...noteOf(form),
  },
});

/** Adds a session and its presenters as one step, in the season the calendar gives its day. */
export const addPresentedSession = (
  form: SessionForm,
  number: number,
  season: string | undefined,
  presenters: PresenterRow[],
): Step => ({
  name: "schedule.set",
  args: {
    season,
    kind: form.kind,
    rows: [{ number, date: form.date, ...noteOf(form) }, ...presenters],
  },
});

/** The season new sessions went to, as sessions.add or schedule.set answers. */
export function seasonAdded(answer: {
  season?: string;
  sessions?: { run_season: string | null; season: string }[];
}): string | undefined {
  const made = answer.sessions?.[0];
  return made?.run_season ?? made?.season ?? answer.season;
}

/**
 * What changed about a session that exists: its presenters, then, where those after it
 * move too, the numbers `following` by the same days in one step, then the rest of its own.
 */
export function changeSession(
  session: EditableSession,
  form: SessionForm,
  presenters: PresenterRow[],
  following: number[] | null,
): Step[] {
  const { season, kind } = session;
  const moved = daysMoved(session, form);
  const note = form.note.trim();
  const own =
    session.number !== null
      ? Number(form.number) !== session.number
        ? { new_number: Number(form.number) }
        : {}
      : {
          ...(form.title.trim() !== session.title ? { title: form.title.trim() } : {}),
          ...(form.kind !== kind ? { new_kind: form.kind } : {}),
          ...(form.until !== (session.until ?? "") ? { ends_on: form.until } : {}),
        };
  return [
    ...(presenters.length
      ? [{ name: "schedule.set" as const, args: { season, kind, rows: presenters } }]
      : []),
    ...(following
      ? [
          {
            name: "sessions.update" as const,
            args: { season, kind, numbers: following, shift_days: moved },
          },
        ]
      : []),
    ...changeSteps(
      "sessions.update",
      { session: session.id },
      {
        ...(note !== (session.note ?? "") ? { note } : {}),
        ...own,
        ...(moved && !following ? { date: form.date } : {}),
      },
    ),
  ];
}

/** sessions.remove's plan. */
export type SessionsRemoval = {
  with_them: { talks: number; attendance: number; talk_files: number };
};

/** What is deleted with sessions, in words. */
export function goesWithSessions({ with_them }: SessionsRemoval): string {
  const { talks, attendance, talk_files } = with_them;
  const gone = [
    talks ? `발표 ${talks}개` : "",
    talk_files ? `발표자료 ${talk_files}개` : "",
    attendance ? `출결 기록 ${attendance}건` : "",
  ].filter(Boolean);
  return gone.length ? `${gone.join(", ")}도 함께 삭제됩니다.` : "함께 삭제되는 기록은 없습니다.";
}

// A season's schedule -----------------------------------------------------------------

/** The places of a session's presenters: its run's tracks, or the one place of a run without them. */
export const placesOf = (tracks: readonly string[]) => (tracks.length ? tracks : [NO_TRACK]);

/** Why a schedule cannot be saved yet over the one `stored`, or null. */
export function scheduleProblem(
  stored: Schedule,
  rows: readonly DraftRow[],
  tracks: readonly string[],
): string | null {
  const undated = rows.find((row) => !row.gone && !row.date);
  if (undated) return `${undated.number}회의 날짜를 선택해 주세요.`;
  // A track goes once nobody presents in it: its talks would have no place left.
  const kept = new Set(tracks.map((track) => track.toLowerCase()));
  const held = stored.tracks.filter(
    (track) =>
      !kept.has(track.toLowerCase()) &&
      stored.rows.some(
        (row) => row.track === track && (row.speakers?.length || row.guests?.length),
      ),
  );
  return held.length
    ? `발표자가 있는 트랙은 제거할 수 없습니다: ${held.join(", ")}. 트랙을 다시 추가하고 발표자를 먼저 변경해 저장해 주세요.`
    : null;
}

export function scheduleSteps(
  { season, kind }: { season: string; kind: string },
  stored: Schedule,
  rows: DraftRow[],
  tracks: string[],
): Step[] {
  const changed = changedRows(draftRows(stored), rows, tracks);
  const retracked = tracks.join("\n") !== stored.tracks.join("\n");
  const gone = rows.filter((row) => row.gone).map((row) => row.number);
  return [
    ...changeSteps(
      "schedule.set",
      { season, kind },
      { ...(retracked ? { tracks } : {}), ...(changed.length ? { rows: changed } : {}) },
    ),
    // After the talks that moved off them, so only what is still there is deleted.
    ...(gone.length
      ? [{ name: "sessions.remove" as const, args: { season, kind, numbers: gone } }]
      : []),
  ];
}

/** Who gives no talk in a season as its schedule now stands, by grade; of one `grade` where the program is its own. */
export function stillWithoutTalk(
  stored: Schedule,
  rows: DraftRow[],
  grade: "junior" | "senior" | null,
) {
  const before = draftRows(stored);
  return (
    (["senior", "junior"] as const)
      .filter((name) => !grade || grade === name)
      .map((name) => ({
        name,
        people: withoutTalk(stored.without_talk[name] ?? [], before, rows),
      }))
      // People taken off are of either grade, so with both shown they are listed under the first only.
      .map((group, i, all) => ({
        ...group,
        people: i ? group.people.filter((person) => !all[0].people.includes(person)) : group.people,
      }))
      .filter((group) => group.people.length)
  );
}
