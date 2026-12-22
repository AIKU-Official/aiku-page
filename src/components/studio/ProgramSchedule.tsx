"use client";

import clsx from "clsx";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

import { PersonName } from "@/components/projects/PersonName";
import { Pill } from "@/components/ui/Pill";
import { formatDay } from "@/lib/activity/calendar";
import type { ProgramSession, ProgramTalk } from "@/lib/studio/load-sessions";
import { PROGRAMS, type ProgramSlug } from "@/lib/studio/programs";

import { JumpButton } from "./JumpButton";
import { SeasonPart } from "./SeasonPart";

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
 * nothing is kept twice, and it is only read: the cards open the sessions.
 * DeepIntoDeep has none. The next session is in the program's colour, and the
 * ones the viewer presents at are tinted lighter with it, their name in it.
 * A season longer than SHOWN_ROWS scrolls within that height, blurred towards
 * the edges, and opens with the next session in the middle, or the last
 * one when none is planned; 다음 회차 brings it
 * back there, from another season too.
 */
export function ProgramSchedule({
  slug,
  season,
  sessions,
  now,
  viewer,
  next,
  target,
  onSeason,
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
  /** Shows another season. */
  onSeason: (season: string) => void;
}) {
  const rows = [...sessions].sort((a, b) => a.date.localeCompare(b.date));
  // The row the table opens on: the next session, or the last one once the season is over.
  const last = rows.at(-1);
  const focus =
    rows.find((session) => session.id === next?.id) ??
    (last && (last.until ?? last.date) < now ? last : undefined);
  const { scroller, body, frame, hidden, onScroll, showFocus } = useRowWindow(focus?.id);
  // Every presenter has a slot as wide as the season's longest name, so the first, second and
  // third ones stand under each other in every row.
  const slot = Math.max(
    ...rows.flatMap((session) =>
      session.talks.flatMap((talk) => talk.speakers.map((person) => nameWidth(person.name))),
    ),
    nameWidth("홍길동"),
  );
  const names = (talks: ProgramTalk[], session: ProgramSession) => (
    <Presenters talks={talks} viewer={viewer} upcoming={session.date >= now} slot={slot} />
  );
  const tracks = rows[0]?.tracks ?? [];
  const columns: Column[] = tracks.length
    ? tracks.map((track) => ({
        key: track.id,
        label: track.label,
        title: track.name,
        cell: (session) =>
          names(
            session.talks.filter((talk) => talk.track?.id === track.id),
            session,
          ),
      }))
    : [{ key: "speakers", label: "발표자", cell: (session) => names(session.talks, session) }];

  return (
    <SeasonPart
      title="일정표"
      action={
        <JumpButton
          onClick={() => (target.season === season ? showFocus() : onSeason(target.season))}
        >
          다음 회차
        </JumpButton>
      }
    >
      <div className="relative isolate overflow-hidden rounded-card border border-line bg-surface">
        <div
          ref={scroller}
          onScroll={onScroll}
          role={frame ? "region" : undefined}
          aria-label={frame ? `${season} 일정표` : undefined}
          tabIndex={frame ? 0 : undefined}
          className="overflow-auto"
          style={{ maxHeight: frame?.height }}
        >
          <table className="w-full border-separate border-spacing-0 text-left text-[0.9375rem]">
            <caption className="sr-only">{`${season} ${PROGRAMS[slug].label} 일정표`}</caption>
            <thead>
              <tr className="text-small text-muted">
                <Heading className="w-24 max-sm:w-px">회차</Heading>
                <Heading className="w-52 max-sm:w-px">날짜</Heading>
                {columns.map((column) => (
                  <Heading key={column.key}>
                    <span title={column.title}>{column.label}</span>
                  </Heading>
                ))}
              </tr>
            </thead>
            <Spacer height={frame?.above} />
            <tbody
              ref={body}
              className="[&>tr:not(:first-child)>*]:border-t [&>tr:not(:first-child)>*]:border-soft-line"
            >
              {rows.map((session) => (
                <tr
                  key={session.id}
                  data-focus={session.id === focus?.id || undefined}
                  className={clsx(
                    "align-baseline",
                    session.id === next?.id
                      ? "bg-green-200"
                      : presents(session, viewer) && "bg-green-100",
                  )}
                >
                  <th
                    scope="row"
                    className={clsx(
                      CELL,
                      "font-semibold whitespace-nowrap tabular-nums",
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
                    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="whitespace-nowrap">{formatDay(session.date)}</span>
                      {session.id === next?.id ? (
                        // On phones the row's colour says it, so the row stays one line.
                        <span className="inline-flex max-sm:hidden">
                          <Pill tone="bg-green-700 text-surface">
                            {session.date === now ? "오늘" : "다음"}
                          </Pill>
                        </span>
                      ) : null}
                    </span>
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
                </tr>
              ))}
            </tbody>
            <Spacer height={frame?.below} />
          </table>
        </div>
        {frame ? (
          <>
            <Fade edge="top" offset={frame.head} shown={hidden.above} />
            <Fade edge="bottom" shown={hidden.below} />
          </>
        ) : null}
      </div>
    </SeasonPart>
  );
}

const presents = (session: ProgramSession, member: string) =>
  session.talks.some((talk) => talk.speakers.some((person) => person.member?.id === member));

/** How many sessions the table shows at once; a longer season scrolls. */
const SHOWN_ROWS = 7;

/** The table's window when it scrolls, in px. */
type Frame = {
  height: number;
  head: number;
  /** Empty room over the first row and under the last, so the next session can sit in the middle. */
  above: number;
  below: number;
  /** Where it opens. */
  start: number;
};

/**
 * Keeps a table to the height of SHOWN_ROWS of its rows and opens it with the
 * row marked `data-focus` in the middle, or on its first rows when none is. Rows differ
 * in height (names wrap on phones), so they are measured, again whenever the
 * table changes size. `frame` is null when every row fits.
 */
function useRowWindow(focus: string | undefined) {
  const scroller = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLTableSectionElement>(null);
  const [frame, setFrame] = useState<Frame | null>(null);
  const [hidden, setHidden] = useState({ above: false, below: false });

  useLayoutEffect(() => {
    const rows = body.current;
    if (!rows) return;
    const measure = () => {
      const count = rows.rows.length;
      const all = rows.getBoundingClientRect();
      const head = rows.parentElement!.querySelector("thead")!.getBoundingClientRect().height;
      let found: Frame | null = null;
      if (count > SHOWN_ROWS) {
        const shown = (all.height / count) * SHOWN_ROWS;
        const next = rows.querySelector("[data-focus]")?.getBoundingClientRect();
        const start = next ? next.top - all.top + next.height / 2 - shown / 2 : 0;
        const above = Math.max(0, -start);
        found = {
          height: head + shown,
          head,
          above,
          below: Math.max(0, start + shown - all.height),
          start: start + above,
        };
      }
      setFrame((old) => (JSON.stringify(old) === JSON.stringify(found) ? old : found));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(rows);
    return () => observer.disconnect();
  }, [focus]);

  const look = (within: Frame) => {
    const box = scroller.current;
    if (!box) return;
    const above = box.scrollTop > within.above + 1;
    const below = box.scrollTop + box.clientHeight < box.scrollHeight - within.below - 1;
    setHidden((old) => (old.above === above && old.below === below ? old : { above, below }));
  };

  useLayoutEffect(() => {
    if (!frame || !scroller.current) return;
    scroller.current.scrollTop = frame.start;
    look(frame);
  }, [frame]);

  /** Brings that row back to the middle, with a blink so it is found even when nothing moves. */
  const showFocus = () => {
    // The page is moved to the table, not to the row: that would also move the table and stop it short.
    scroller.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    if (frame) scroller.current?.scrollTo({ top: frame.start, behavior: "smooth" });
    const row = body.current?.querySelector("[data-focus]");
    row?.animate({ opacity: [1, 0.35, 1] }, { duration: 600, easing: "ease-in-out" });
  };

  return { scroller, body, frame, hidden, onScroll: () => frame && look(frame), showFocus };
}

/** Empty room before the first row or after the last. */
function Spacer({ height }: { height?: number }) {
  if (!height) return null;
  return (
    <tbody aria-hidden="true">
      <tr>
        <td className="p-0" style={{ height }} />
      </tr>
    </tbody>
  );
}

/** The rows passing out of sight at an edge, blurred under the fade the Dashboard's calendar has. */
function Fade({
  edge,
  offset = 0,
  shown,
}: {
  edge: "top" | "bottom";
  offset?: number;
  shown: boolean;
}) {
  return (
    <div
      aria-hidden="true"
      style={{ [edge]: offset }}
      className={clsx(
        "pointer-events-none absolute inset-x-0 z-1 h-14 from-surface to-transparent backdrop-blur-[2px] transition-opacity duration-200",
        edge === "top" ? "bg-linear-to-b mask-b-from-30%" : "bg-linear-to-t mask-t-from-30%",
        !shown && "opacity-0",
      )}
    />
  );
}

const CELL = "px-5 py-3 max-sm:px-2.5 max-sm:py-2.5 max-sm:first:pl-4 max-sm:last:pr-4";

function Heading({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <th
      scope="col"
      className={clsx(
        CELL,
        "sticky top-0 z-2 border-b border-line bg-surface-soft font-medium whitespace-nowrap",
        className,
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

/** Who presents, in order, the viewer's own name in the program's colour. */
function Presenters({
  talks,
  viewer,
  upcoming,
  slot,
}: {
  talks: ProgramTalk[];
  viewer: string;
  upcoming: boolean;
  /** Each name's width, in em. */
  slot: number;
}) {
  const people = talks.flatMap((talk) =>
    talk.speakers.map((person) => ({ key: `${talk.id} ${person.name}`, person })),
  );
  if (!people.length) return upcoming ? <span className="text-muted">미정</span> : <Blank />;
  return (
    <span
      className="grid gap-x-6 gap-y-1 max-sm:gap-x-2.5"
      style={{ gridTemplateColumns: `repeat(auto-fill, ${slot}em)` }}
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
