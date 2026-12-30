"use client";

import clsx from "clsx";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";

import { ManageButton } from "@/components/edit/ManageButton";
import { PersonName } from "@/components/projects/PersonName";
import { Pill } from "@/components/ui/Pill";
import { formatDay } from "@/lib/activity/calendar";
import type { ProgramSession, ProgramTalk } from "@/lib/studio/load-sessions";
import { PROGRAMS, type ProgramSlug } from "@/lib/studio/programs";
import { sessionAnchor } from "@/lib/studio/timeline";

import { RoundButton } from "@/components/ui/RoundButton";
import { SeasonPart } from "./SeasonPart";
import { UploadLabel } from "./TalkUpload";

/** The table's columns after the number and the date: a heading, and what a session puts under it. */
type Column = {
  key: string;
  label: string;
  title?: string;
  cell: (session: ProgramSession) => ReactNode;
};

/**
 * A season's schedule at a glance, first session first: which number is on
 * which day and who presents, with a column per track where the run has tracks
 * (Momentum). It is drawn from the same sessions as the cards under it, so
 * nothing is kept twice, and a row opens nothing: the cards open the sessions.
 * On the viewer's own rows a button opens the form of their talk, so that they
 * can upload long before the session has a card; it stays in sight at the
 * right however many tracks there are. Those who run the program have a pencil
 * there on every row, which edits or deletes that one session, a "+" by the
 * table's name that adds one, and 전체 수정 for the season at once.
 * DeepIntoDeep has none. The next session is in the program's colour, and the
 * ones the viewer presents at are tinted lighter with it, their name in it.
 * A season longer than SHOWN_ROWS scrolls within that height, blurred towards
 * the edges, and opens with the next session in the middle, or the last
 * one when none is planned; 다음 회차 brings it
 * back there, from another season too. On a narrow screen the presenters scroll
 * sideways beside the session numbers, which stay.
 */
export function ProgramSchedule({
  slug,
  season,
  sessions,
  now,
  viewer,
  next,
  target,
  marked,
  onSeason,
  onUpload,
  manage,
}: {
  slug: ProgramSlug;
  season: string;
  /** The season's sessions, in any order. */
  sessions: ProgramSession[];
  /** Today in Korea. */
  now: string;
  /** The signed-in member's id. */
  viewer: string;
  /** The program's next session, in this season or another; null when none is planned. */
  next: ProgramSession | null;
  /** The session 다음 회차 goes to: the next one, or the program's last when none is planned. */
  target: ProgramSession;
  /** The anchor (sessionAnchor) of a session just come to from the calendar, for a moment. */
  marked: string | null;
  /** Shows another season. */
  onSeason: (season: string) => void;
  /** Opens the form of one of the viewer's own talks. */
  onUpload: (talkId: string) => void;
  /** For those who may edit: adding a session, editing one, or the whole season's schedule. */
  manage?: { add: () => void; edit: (session: ProgramSession) => void; editAll: () => void };
}) {
  const rows = [...sessions].sort((a, b) => a.date.localeCompare(b.date));
  // The row the table opens on: the next session, or the last one once the season is over.
  const last = rows.at(-1);
  const focus =
    rows.find((session) => session.id === next?.id) ??
    (last && (last.until ?? last.date) < now ? last : undefined);
  const { scroller, body, frame, hidden, onScroll, showFocus } = useRowWindow(
    focus?.id,
    marked && `${marked}-row`,
  );
  // Every presenter has a slot as wide as the season's longest name, so the first, second and
  // third ones stand under each other in every row.
  const slot = Math.max(
    ...rows.flatMap((session) =>
      session.talks.flatMap((talk) => talk.speakers.map((person) => nameWidth(person.name))),
    ),
    nameWidth("홍길동"),
  );
  // A column of presenters: the talks a session has in it, side by side, never wrapped.
  const presenters = (talksOf: (session: ProgramSession) => ProgramTalk[]) => {
    const slots = Math.max(1, ...rows.map((session) => speakersOf(talksOf(session)).length));
    return function cell(session: ProgramSession) {
      return (
        <Presenters
          talks={talksOf(session)}
          viewer={viewer}
          upcoming={session.date >= now}
          columns={`repeat(${slots}, ${slot}em)`}
        />
      );
    };
  };
  const tracks = rows[0]?.tracks ?? [];
  const columns: Column[] = tracks.length
    ? tracks.map((track) => ({
        key: track.id,
        label: track.label,
        title: track.name,
        cell: presenters((session) => session.talks.filter((talk) => talk.track?.id === track.id)),
      }))
    : [{ key: "speakers", label: "발표자", cell: presenters((session) => session.talks) }];

  // The rows' buttons have a column of their own at the right: the viewer's uploads, only in a
  // season they present in, and the pencils of those who edit.
  const buttons =
    Boolean(manage) || rows.some((session) => session.talks.some((talk) => talk.mine));
  const pencil = (session: ProgramSession) =>
    manage ? (
      <ManageButton
        kind="edit"
        label={`${session.title} 수정`}
        onClick={() => manage.edit(session)}
      />
    ) : null;

  const scrolls = Object.values(hidden).some(Boolean);

  return (
    <SeasonPart
      title="일정표"
      action={
        <span className="flex items-center gap-1.5">
          {manage ? (
            <>
              <ManageButton kind="add" label="회차 추가" onClick={manage.add} />
              <RoundButton onClick={manage.editAll}>전체 수정</RoundButton>
            </>
          ) : null}
          <RoundButton
            onClick={() => (target.season === season ? showFocus() : onSeason(target.season))}
          >
            다음 회차
          </RoundButton>
        </span>
      }
    >
      <div className="relative isolate overflow-hidden rounded-card border border-line bg-surface">
        <div
          ref={scroller}
          onScroll={onScroll}
          role="region"
          aria-label={`${season} 일정표`}
          tabIndex={scrolls ? 0 : undefined}
          data-left={hidden.left || undefined}
          data-right={hidden.right || undefined}
          className="group/table overflow-auto overscroll-x-contain"
          style={{ maxHeight: frame?.height ?? undefined }}
        >
          <table className="w-full border-separate border-spacing-0 text-left text-[0.9375rem]">
            <caption className="sr-only">{`${season} ${PROGRAMS[slug].label} 일정표`}</caption>
            <thead>
              <tr className="text-small text-muted">
                <Heading
                  className={clsx(
                    PINNED_FADE,
                    "left-0 z-3 w-24 [--row:var(--color-surface-soft)] max-sm:w-px",
                  )}
                >
                  회차
                </Heading>
                <Heading className="z-2 w-52 max-sm:w-px">날짜</Heading>
                {columns.map((column) => (
                  <Heading key={column.key}>
                    <span title={column.title}>{column.label}</span>
                  </Heading>
                ))}
                {buttons ? (
                  <Heading className={clsx(BUTTON_CELL, "z-3 [--row:var(--color-surface-soft)]")}>
                    <span className="sr-only">{manage ? "수정" : "내 발표"}</span>
                  </Heading>
                ) : null}
              </tr>
            </thead>
            <tbody
              ref={body}
              className="[&>tr:not(:first-child)>*]:border-t [&>tr:not(:first-child)>*]:border-soft-line"
            >
              {rows.map((session) => (
                <tr
                  key={session.id}
                  id={`${sessionAnchor(session.date)}-row`}
                  data-focus={session.id === focus?.id || undefined}
                  className={clsx(
                    "bg-(--row) align-baseline",
                    session.id === next?.id
                      ? "[--row:color-mix(in_srgb,var(--color-green-200)_60%,var(--color-surface))]"
                      : presents(session, viewer)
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
                      session.id === next?.id ? "text-green-800" : "text-ink",
                    )}
                  >
                    {session.title}
                  </th>
                  <td
                    className={clsx(
                      CELL,
                      "tabular-nums",
                      session.id === next?.id ? "font-semibold text-green-800" : "text-body",
                    )}
                  >
                    <span className="inline-flex items-center gap-x-2">
                      <span className="whitespace-nowrap">{formatDay(session.date)}</span>
                      {session.id === next?.id ? (
                        // On phones the row's colour says it, so the row stays one line.
                        <span className="inline-flex max-sm:hidden">
                          <Pill tone="bg-green-700 text-surface">
                            {session.date === now ? "오늘" : "다음"}
                          </Pill>
                        </span>
                      ) : null}
                      {manage ? <span className="-my-2 sm:hidden">{pencil(session)}</span> : null}
                    </span>
                    {/* On phones here, under the day, where it takes no room from the names. */}
                    <OwnTalks
                      session={session}
                      onUpload={onUpload}
                      className="mt-1.5 flex sm:hidden"
                    />
                    {session.note ? (
                      <span className="block text-small font-normal text-muted">
                        {session.note}
                      </span>
                    ) : null}
                  </td>
                  {columns.map((column) => (
                    <td key={column.key} className={clsx(CELL, "text-ink")}>
                      {column.cell(session)}
                    </td>
                  ))}
                  {buttons ? (
                    <td className={clsx(CELL, BUTTON_CELL, "z-1 bg-(--row) align-middle")}>
                      <span className="-my-1 flex items-center justify-end gap-1.5">
                        <OwnTalks session={session} onUpload={onUpload} className="flex" />
                        {pencil(session)}
                      </span>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {frame ? (
          <>
            <Fade edge="top" style={{ top: frame.head }} shown={hidden.above} />
            <Fade edge="bottom" style={{ bottom: 0 }} shown={hidden.below} />
            {/* Beside the buttons' column, that column's own fade does this. */}
            <div className={clsx("contents", buttons && "sm:hidden")}>
              <Fade edge="right" style={{ right: 0 }} head={frame.head} shown={hidden.right} />
            </div>
          </>
        ) : null}
      </div>
    </SeasonPart>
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

const presents = (session: ProgramSession, member: string) =>
  session.talks.some((talk) => talk.speakers.some((person) => person.member?.id === member));

/** How many sessions the table shows at once; a longer season scrolls. */
const SHOWN_ROWS = 7;

/**
 * How near an end counts as reached, in px. Zoomed browsers round scroll
 * positions, and stop up to a couple of px short of the end.
 */
const SLACK = 4;

/** The table's window, in px. */
type Frame = {
  /** Its height, or null when every row fits. */
  height: number | null;
  /** The heading row's height, which stays put. */
  head: number;
  /** Where it opens; the browser stops it at the ends. */
  start: number;
};

const blink = (row: Element | null | undefined) =>
  row?.animate({ opacity: [1, 0.35, 1] }, { duration: 600, easing: "ease-in-out" });

/**
 * Keeps a table to the height of SHOWN_ROWS of its rows and opens it with the
 * row marked `data-focus` in the middle, as far as the table's ends allow, or
 * on its first rows when none is. Rows are measured, again whenever the table
 * changes size. `hidden` says on which sides there is more to scroll to.
 */
function useRowWindow(focus: string | undefined, marked: string | null) {
  const scroller = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLTableSectionElement>(null);
  const [frame, setFrame] = useState<Frame | null>(null);
  const [hidden, setHidden] = useState({ above: false, below: false, left: false, right: false });

  const look = () => {
    const box = scroller.current;
    if (!box) return;
    const found = {
      above: box.scrollTop > SLACK,
      below: box.scrollTop + box.clientHeight < box.scrollHeight - SLACK,
      left: box.scrollLeft > SLACK,
      right: box.scrollLeft + box.clientWidth < box.scrollWidth - SLACK,
    };
    setHidden((old) => (JSON.stringify(old) === JSON.stringify(found) ? old : found));
  };

  useLayoutEffect(() => {
    const rows = body.current;
    const box = scroller.current;
    if (!rows || !box) return;
    const measure = () => {
      const count = rows.rows.length;
      const all = rows.getBoundingClientRect();
      const corner = box.querySelector("thead th")!.getBoundingClientRect();
      const scrolls = count > SHOWN_ROWS;
      const shown = scrolls ? (all.height / count) * SHOWN_ROWS : all.height;
      const row = rows.querySelector("[data-focus]")?.getBoundingClientRect();
      const start = row ? row.top - all.top + row.height / 2 - shown / 2 : 0;
      const found: Frame = {
        height: scrolls ? corner.height + shown : null,
        head: corner.height,
        // Near the end, further than it goes: the browser then stops at the very end, not a px short.
        start: start + shown >= all.height - SLACK ? all.height : Math.max(0, start),
      };
      setFrame((old) => (JSON.stringify(old) === JSON.stringify(found) ? old : found));
      look();
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(rows);
    observer.observe(box);
    return () => observer.disconnect();
  }, [focus]);

  useLayoutEffect(() => {
    if (!frame || !scroller.current) return;
    scroller.current.scrollTop = frame.start;
    look();
  }, [frame]);

  // Come to at one session: its row in the middle instead.
  useEffect(() => {
    const box = scroller.current;
    const row = marked ? body.current?.querySelector(`[id="${marked}"]`) : null;
    if (!row || !box || !frame) return;
    const at = row.getBoundingClientRect();
    const view = box.getBoundingClientRect();
    box.scrollTop += (at.top + at.bottom) / 2 - (view.top + frame.head + view.bottom) / 2;
    blink(row);
  }, [marked, frame]);

  /** Brings that row back to the middle, with a blink so it is found even when nothing moves. */
  const showFocus = () => {
    // The page is moved to the table, not to the row: that would also move the table and stop it short.
    scroller.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    if (frame) scroller.current?.scrollTo({ top: frame.start, behavior: "smooth" });
    blink(body.current?.querySelector("[data-focus]"));
  };

  return { scroller, body, frame, hidden, onScroll: look, showFocus };
}

const FADES = {
  top: "inset-x-0 h-14 bg-linear-to-b mask-b-from-30%",
  bottom: "inset-x-0 h-14 bg-linear-to-t mask-t-from-30%",
  right: "inset-y-0 w-6 bg-linear-to-l mask-l-from-30%",
};

/**
 * What passes out of sight at an edge, blurred under the fade the Dashboard's
 * calendar has; narrower at the side, where it also covers the heading row
 * (`head` px high) in that row's own grey. The left side is PINNED_FADE.
 */
function Fade({
  edge,
  style,
  head,
  shown,
}: {
  edge: keyof typeof FADES;
  style: CSSProperties;
  head?: number;
  shown: boolean;
}) {
  const className = clsx(
    "pointer-events-none absolute z-2 to-transparent backdrop-blur-[2px] transition-opacity duration-200",
    FADES[edge],
    !shown && "opacity-0",
  );
  return (
    <>
      <div
        aria-hidden="true"
        style={{ ...style, ...(head ? { top: head } : null) }}
        className={clsx(className, "from-surface")}
      />
      {head ? (
        <div
          aria-hidden="true"
          // One px short, so the heading row's rule runs on under it.
          style={{ ...style, bottom: "auto", height: head - 1 }}
          className={clsx(className, "from-surface-soft")}
        />
      ) : null}
    </>
  );
}

/**
 * The fade at the right of the session numbers, which what scrolls sideways
 * passes under, in the row's own colour (`--row`) and only once scrolled.
 */
const PINNED_FADE =
  "after:pointer-events-none after:absolute after:inset-y-0 after:left-full after:w-6 after:bg-linear-to-r after:from-(--row) after:to-transparent after:mask-r-from-30% after:opacity-0 after:backdrop-blur-[2px] after:transition-opacity after:duration-200 group-data-left/table:after:opacity-100";

/**
 * The column of the rows' buttons: it stays at the right however many tracks
 * there are, and the names pass under it with PINNED_FADE's fade, mirrored. On
 * phones it is left out, the buttons being by the day there.
 */
const BUTTON_CELL =
  "sticky right-0 w-px whitespace-nowrap max-sm:hidden before:pointer-events-none before:absolute before:inset-y-0 before:right-full before:w-6 before:bg-linear-to-l before:from-(--row) before:to-transparent before:mask-l-from-30% before:opacity-0 before:backdrop-blur-[2px] before:transition-opacity before:duration-200 group-data-right/table:before:opacity-100";

const CELL = "px-5 py-3 max-sm:px-2.5 max-sm:py-2.5 max-sm:first:pl-4 max-sm:last:pr-4";

function Heading({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <th
      scope="col"
      className={clsx(
        CELL,
        "sticky top-0 border-b border-line bg-surface-soft font-medium whitespace-nowrap",
        className ?? "z-2",
      )}
    >
      {children}
    </th>
  );
}

const Blank = () => <span className="text-muted">—</span>;

/** About how wide a name is set, in em: a Korean letter is nearly square, a Latin one half that. */
const nameWidth = (name: string) =>
  [...name].reduce((width, letter) => width + (/[가-힣]/.test(letter) ? 0.9 : 0.6), 0);

const speakersOf = (talks: ProgramTalk[]) =>
  talks.flatMap((talk) =>
    talk.speakers.map((person) => ({ key: `${talk.id} ${person.name}`, person })),
  );

/** Who presents, in order, the viewer's own name in the program's colour. */
function Presenters({
  talks,
  viewer,
  upcoming,
  columns,
}: {
  talks: ProgramTalk[];
  viewer: string;
  upcoming: boolean;
  /** The names' slots, the same in every row. */
  columns: string;
}) {
  const people = speakersOf(talks);
  if (!people.length) return upcoming ? <span className="text-muted">미정</span> : <Blank />;
  return (
    <span className="grid gap-x-6 max-sm:gap-x-2.5" style={{ gridTemplateColumns: columns }}>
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
