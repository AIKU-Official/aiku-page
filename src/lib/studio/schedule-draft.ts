import { peopleArgs, samePeople, type Person } from "@/lib/members/people";
import { addDays } from "@/lib/studio/timeline";

import type { Schedule } from "./session-edits";

// A season's schedule while it is edited (ScheduleEditor): one row a session, its
// presenters by track. Apart from the form so that what a save sends can be tested.

/** The place of presenters in a run without tracks. */
export const NO_TRACK = "";

export type DraftRow = {
  number: number;
  date: string;
  note: string;
  /** Presenters by track label, or under NO_TRACK. */
  people: Record<string, Person[]>;
  /** Marked to be deleted when the schedule is saved. */
  gone: boolean;
};

/** "이찬(7기)", as the schedule names one of several namesakes, without its generation. */
const plainName = (ref: string) => ref.replace(/\(\d+기?\)$/, "");

export function draftRows(schedule: Schedule): DraftRow[] {
  const rows = new Map<number, DraftRow>();
  for (const line of schedule.rows) {
    const row = rows.get(line.number) ?? {
      number: line.number,
      date: line.date,
      note: line.note ?? "",
      people: {},
      gone: false,
    };
    row.people[line.track ?? NO_TRACK] = [
      ...(line.speakers ?? []).map((ref) => ({ ref, name: plainName(ref), guest: false })),
      ...(line.guests ?? []).map((ref) => ({ ref, name: ref, guest: true })),
    ];
    rows.set(line.number, row);
  }
  return [...rows.values()].sort((a, b) => a.number - b.number);
}

/** The row after the last: the next number, a week later. */
export function nextRow(rows: DraftRow[]): DraftRow {
  const last = rows.at(-1);
  return {
    number: (last?.number ?? 0) + 1,
    date: last?.date ? addDays(last.date, 7) : "",
    note: "",
    people: {},
    gone: false,
  };
}

/**
 * What schedule.set is given for the rows that changed since `before`: a line
 * for a session's day and remark, and one for each track whose presenters are
 * not as they were. Rows left alone are not sent, so nobody else's change to
 * them is undone.
 */
export function changedRows(before: DraftRow[], after: DraftRow[], tracks: string[]) {
  const places = tracks.length ? tracks : [NO_TRACK];
  return after
    .filter((row) => !row.gone)
    .flatMap((row) => {
      const old = before.find((other) => other.number === row.number);
      const note = row.note.trim();
      const own = {
        ...(row.date !== old?.date ? { date: row.date } : {}),
        ...(note !== (old?.note ?? "") ? { note } : {}),
      };
      return [
        ...(Object.keys(own).length ? [{ number: row.number, ...own }] : []),
        ...places
          .filter((place) => !samePeople(row.people[place] ?? [], old?.people[place] ?? []))
          .map((place) => ({
            number: row.number,
            ...(place ? { track: place } : {}),
            ...peopleArgs(row.people[place] ?? [], "speakers"),
          })),
      ];
    });
}

/** Those the schedule had without a talk, less the ones placed since and with the ones taken off. */
export function withoutTalk(names: string[], before: DraftRow[], after: DraftRow[]): string[] {
  const placed = (rows: DraftRow[]) =>
    new Set(
      rows
        .filter((row) => !row.gone)
        .flatMap((row) => Object.values(row.people).flat())
        .filter((person) => !person.guest)
        .map((person) => person.name),
    );
  const now = placed(after);
  const taken = [...placed(before)].filter((name) => !now.has(name));
  return [...names.map(plainName).filter((name) => !now.has(name)), ...taken];
}
