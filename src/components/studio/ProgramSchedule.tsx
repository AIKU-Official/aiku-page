"use client";

import clsx from "clsx";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

import { PersonName } from "@/components/projects/PersonName";
import { Pill } from "@/components/ui/Pill";
import { formatDay } from "@/lib/activity/calendar";
import type { ProgramSession, ProgramTalk } from "@/lib/studio/load-sessions";
import { PROGRAMS, sessionHref, type ProgramSlug } from "@/lib/studio/programs";

/** The table's columns after the number and the date: a heading, and what a session puts under it. */
type Column = {
  key: string;
  label: string;
  title?: string;
  cell: (session: ProgramSession) => ReactNode;
};

/**
 * A season's schedule at a glance, first session first: which number is on
 * which day and who presents. It is drawn from the same sessions as the cards
 * under it, so nothing is kept twice. A run with tracks (Momentum) has a column
 * per track. DeepIntoDeep has no schedule; its cards say as much.
 * The next session is in the program's colour, and so is the viewer's own
 * name. A row opens the session's page where the program has them, as its card
 * does. A season longer than SHOWN_ROWS scrolls within that height, blurred
 * towards the edges, and opens with the next session in the middle.
 */
export function ProgramSchedule({
  slug,
  season,
  sessions,
  now,
  viewer,
}: {
  slug: ProgramSlug;
  season: string;
  /** The season's sessions, in any order. */
  sessions: ProgramSession[];
  /** Today in Korea. */
  now: string;
  /** The signed-in member's id. */
  viewer: string;
}) {
  const router = useRouter();
  const { scroller, body, frame, hidden, onScroll } = useRowWindow();
  const rows = [...sessions].sort((a, b) => a.date.localeCompare(b.date));
  const next = rows.find((session) => (session.until ?? session.date) >= now);
  const opens = PROGRAMS[slug].sessionPage;
  const names = (talks: ProgramTalk[], session: ProgramSession) => (
    <Presenters talks={talks} viewer={viewer} upcoming={session.date >= now} />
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
                data-next={session === next || undefined}
                onClick={opens ? () => router.push(sessionHref(slug, session.id)) : undefined}
                className={clsx(
                  "align-baseline transition-colors",
                  session === next ? "bg-green-100" : opens && "hover:bg-surface-soft",
                  opens && "cursor-pointer",
                )}
              >
                <th
                  scope="row"
                  className={clsx(
                    CELL,
                    "font-semibold whitespace-nowrap tabular-nums",
                    session === next ? "text-green-800" : "text-ink",
                  )}
                >
                  {opens ? (
                    <Link
                      href={sessionHref(slug, session.id)}
                      onClick={(event) => event.stopPropagation()}
                      className="rounded-sm underline-offset-4 hover:underline"
                    >
                      {session.title}
                    </Link>
                  ) : (
                    session.title
                  )}
                </th>
                <td
                  className={clsx(
                    CELL,
                    "tabular-nums",
                    session === next ? "font-semibold text-green-800" : "text-body",
                  )}
                >
                  <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="whitespace-nowrap">{formatDay(session.date)}</span>
                    {session === next ? (
                      // On phones the row's colour says it, so the row stays one line.
                      <span className="inline-flex max-sm:hidden">
                        <Pill tone="bg-green-700 text-surface">
                          {session.date === now ? "오늘" : "다음"}
                        </Pill>
                      </span>
                    ) : null}
                  </span>
                  {session.note ? (
                    <span className="block text-small font-normal text-muted">{session.note}</span>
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
  );
}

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
 * row marked `data-next` in the middle, or at the top when none is. Rows differ
 * in height (names wrap on phones), so they are measured, again whenever the
 * table changes size. `frame` is null when every row fits.
 */
function useRowWindow() {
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
        const next = rows.querySelector("[data-next]")?.getBoundingClientRect();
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
  }, []);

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

  return { scroller, body, frame, hidden, onScroll: () => frame && look(frame) };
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

/** Who presents, in order, the viewer's own name in the program's colour. */
function Presenters({
  talks,
  viewer,
  upcoming,
}: {
  talks: ProgramTalk[];
  viewer: string;
  upcoming: boolean;
}) {
  const people = talks.flatMap((talk) =>
    talk.speakers.map((person) => ({ key: `${talk.id} ${person.name}`, person })),
  );
  if (!people.length) return upcoming ? <span className="text-muted">미정</span> : <Blank />;
  return (
    <span className="flex flex-wrap gap-x-6 gap-y-1 max-sm:gap-x-3">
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
