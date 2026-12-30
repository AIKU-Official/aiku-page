// What a season's schedule puts in its table: its columns of presenters, how
// wide a name's place is, and the row it opens on. Pure, safe to import anywhere.

import { isOver } from "./timeline";
import { talksIn } from "./tracks";
import type { ProgramSession, ProgramTalk } from "./types";

/** A column of presenters: everyone's, or a track's where the run has tracks. */
export type PresenterColumn = {
  key: string;
  label: string;
  /** Its full name, on hover. */
  title?: string;
  talksOf: (session: ProgramSession) => ProgramTalk[];
  /** The most presenters a session has in it. */
  slots: number;
};

/** Who presents a session's talks, in order. */
export const presentersOf = (talks: ProgramTalk[]) =>
  talks.flatMap((talk) =>
    // By their place: two presenters may share a name.
    talk.speakers.map((person, index) => ({ key: `${talk.id} ${index}`, person })),
  );

export function presenterColumns(rows: ProgramSession[]): PresenterColumn[] {
  const tracks = rows[0]?.tracks ?? [];
  const columns: Omit<PresenterColumn, "slots">[] = tracks.length
    ? tracks.map((track) => ({
        key: track.id,
        label: track.label,
        title: track.name,
        talksOf: (session) => talksIn(session, track.id),
      }))
    : [{ key: "speakers", label: "발표자", talksOf: (session) => session.talks }];
  return columns.map((column) => ({
    ...column,
    slots: Math.max(1, ...rows.map((session) => presentersOf(column.talksOf(session)).length)),
  }));
}

/** About how wide a name is set, in em: a Korean letter is nearly square, a Latin one half that. */
const nameWidth = (name: string) =>
  [...name].reduce((width, letter) => width + (/[가-힣]/.test(letter) ? 0.9 : 0.6), 0);

/**
 * The width of every presenter's place, in em: the season's longest name, so
 * that the first, second and third ones stand under each other in every row.
 */
export const nameSlot = (rows: ProgramSession[]) =>
  Math.max(
    ...rows.flatMap((session) =>
      presentersOf(session.talks).map(({ person }) => nameWidth(person.name)),
    ),
    nameWidth("홍길동"),
  );

/** The row the table opens on: the next session, or the last one once the season is over. */
export function openingRow(
  /** First session first. */
  rows: ProgramSession[],
  next: ProgramSession | null,
  today: string,
): ProgramSession | undefined {
  const last = rows.at(-1);
  return (
    rows.find((session) => session.id === next?.id) ??
    (last && isOver(last, today) ? last : undefined)
  );
}
