import clsx from "clsx";

import { ManageButton } from "@/components/edit/ManageButton";
import { PersonName } from "@/components/people/PersonName";
import { Pill } from "@/components/ui/Pill";
import { RoundButton } from "@/components/ui/RoundButton";
import { type PresenterColumn, presentersOf } from "@/lib/studio/schedule-table";
import { sessionAnchor } from "@/lib/studio/timeline";
import type { ProgramSession } from "@/lib/studio/types";
import { formatDay } from "@/lib/time/days";

import { UploadLabel } from "./TalkUpload";

/** A cell's room, the heading's too. */
export const CELL = "px-5 py-3 max-sm:px-2.5 max-sm:py-2.5 max-sm:first:pl-4 max-sm:last:pr-4";

/**
 * The fade at the right of the session numbers, which what scrolls sideways
 * passes under, in the row's own colour (`--row`) and only once scrolled.
 */
export const PINNED_FADE =
  "after:pointer-events-none after:absolute after:inset-y-0 after:left-full after:w-6 after:bg-linear-to-r after:from-(--row) after:to-transparent after:mask-r-from-30% after:opacity-0 after:backdrop-blur-[2px] after:transition-opacity after:duration-200 group-data-left/table:after:opacity-100";

/**
 * The column of the rows' buttons: it stays at the right however many tracks
 * there are, and the names pass under it with PINNED_FADE's fade, mirrored. On
 * phones it is left out, the buttons being by the day there.
 */
export const BUTTON_CELL =
  "sticky right-0 w-px whitespace-nowrap max-sm:hidden before:pointer-events-none before:absolute before:inset-y-0 before:right-full before:w-6 before:bg-linear-to-l before:from-(--row) before:to-transparent before:mask-l-from-30% before:opacity-0 before:backdrop-blur-[2px] before:transition-opacity before:duration-200 group-data-right/table:before:opacity-100";

/**
 * One session of the schedule: its number, its day with its remark, who presents
 * by column, and the row's buttons, the viewer's own uploads and the pencil of
 * those who edit (`onEdit`). The program's next session is in its colour, one the
 * viewer presents at tinted lighter with it.
 */
export function ScheduleRow({
  session,
  columns,
  slot,
  now,
  viewer,
  next,
  opening,
  buttons,
  onUpload,
  onEdit,
}: {
  session: ProgramSession;
  columns: PresenterColumn[];
  /** The width of a presenter's place in every row, in em. */
  slot: number;
  /** Today in Korea. */
  now: string;
  /** The signed-in member's id. */
  viewer: string;
  /** It is the program's next session. */
  next: boolean;
  /** The table opens on it, and 다음 회차 comes back to it. */
  opening: boolean;
  /** The table has the column of buttons, whether or not this row has any. */
  buttons: boolean;
  onUpload: (talkId: string) => void;
  onEdit?: () => void;
}) {
  const presents = session.talks.some((talk) =>
    talk.speakers.some((person) => person.member?.id === viewer),
  );
  const pencil = onEdit ? (
    <ManageButton kind="edit" label={`${session.title} 수정`} onClick={onEdit} />
  ) : null;
  return (
    <tr
      id={`${sessionAnchor(session.date)}-row`}
      data-focus={opening || undefined}
      className={clsx(
        "bg-(--row) align-baseline",
        next
          ? "[--row:color-mix(in_srgb,var(--color-green-200)_60%,var(--color-surface))]"
          : presents
            ? "[--row:color-mix(in_srgb,var(--color-green-100)_65%,var(--color-surface))]"
            : "[--row:var(--color-surface)]",
      )}
    >
      <th
        scope="row"
        className={clsx(
          CELL,
          // Stays at the left while the rest scrolls sideways, as the calendar's lane names do.
          PINNED_FADE,
          "sticky left-0 z-1 bg-(--row) font-semibold whitespace-nowrap tabular-nums",
          next ? "text-green-800" : "text-ink",
        )}
      >
        {session.title}
      </th>
      <td
        className={clsx(CELL, "tabular-nums", next ? "font-semibold text-green-800" : "text-body")}
      >
        <span className="inline-flex items-center gap-x-2">
          <span className="whitespace-nowrap">{formatDay(session.date)}</span>
          {next ? (
            // On phones the row's colour says it, so the row stays one line.
            <span className="inline-flex max-sm:hidden">
              <Pill tone="bg-green-700 text-surface">{session.date === now ? "오늘" : "다음"}</Pill>
            </span>
          ) : null}
          {pencil ? <span className="-my-2 sm:hidden">{pencil}</span> : null}
        </span>
        {/* On phones here, under the day, where it takes no room from the names. */}
        <OwnTalks session={session} onUpload={onUpload} className="mt-1.5 flex sm:hidden" />
        {session.note ? (
          <span className="block text-small font-normal text-muted">{session.note}</span>
        ) : null}
      </td>
      {columns.map((column) => (
        <td key={column.key} className={clsx(CELL, "text-ink")}>
          <Presenters session={session} column={column} slot={slot} now={now} viewer={viewer} />
        </td>
      ))}
      {buttons ? (
        <td className={clsx(CELL, BUTTON_CELL, "z-1 bg-(--row) align-middle")}>
          <span className="-my-1 flex items-center justify-end gap-1.5">
            <OwnTalks session={session} onUpload={onUpload} className="flex" />
            {pencil}
          </span>
        </td>
      ) : null}
    </tr>
  );
}

/** The button that opens the form of the viewer's own talk in a session; nothing where they have none. */
function OwnTalks({
  session,
  onUpload,
  className,
}: {
  session: ProgramSession;
  onUpload: (talkId: string) => void;
  className: string;
}) {
  const own = session.talks.filter((talk) => talk.mine);
  if (!own.length) return null;
  return (
    <span className={clsx("shrink-0 gap-1.5", className)}>
      {own.map((talk) => (
        <RoundButton key={talk.id} onClick={() => onUpload(talk.id)}>
          <UploadLabel talk={talk} />
        </RoundButton>
      ))}
    </span>
  );
}

/**
 * Who presents in a column, side by side and never wrapped, each in a place as
 * wide as every other row's; the viewer's own name in the program's colour.
 */
function Presenters({
  session,
  column,
  slot,
  now,
  viewer,
}: {
  session: ProgramSession;
  column: PresenterColumn;
  slot: number;
  now: string;
  viewer: string;
}) {
  const people = presentersOf(column.talksOf(session));
  if (!people.length)
    return <span className="text-muted">{session.date >= now ? "미정" : "—"}</span>;
  return (
    <span
      className="grid gap-x-6 max-sm:gap-x-2.5"
      style={{ gridTemplateColumns: `repeat(${column.slots}, ${slot}em)` }}
    >
      {people.map(({ key, person }) => (
        <span
          key={key}
          className={clsx(
            "whitespace-nowrap",
            person.member?.id === viewer && "font-bold text-green-700",
          )}
        >
          <PersonName person={person} />
        </span>
      ))}
    </span>
  );
}
