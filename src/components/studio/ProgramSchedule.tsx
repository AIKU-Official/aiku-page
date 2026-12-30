"use client";

import clsx from "clsx";
import type { ReactNode } from "react";

import { ManageButton } from "@/components/edit/ManageButton";
import { EdgeFade } from "@/components/ui/EdgeFade";
import { RoundButton } from "@/components/ui/RoundButton";
import { PROGRAMS, type ProgramSlug } from "@/lib/studio/programs";
import { nameSlot, openingRow, presenterColumns } from "@/lib/studio/schedule-table";
import { asHeld } from "@/lib/studio/timeline";
import type { ProgramSession } from "@/lib/studio/types";

import { BUTTON_CELL, CELL, PINNED_FADE, ScheduleRow } from "./ScheduleRow";
import { SeasonPart } from "./SeasonPart";
import { useRowWindow } from "./use-row-window";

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
 * A long season scrolls within the table's height (useRowWindow), blurred
 * towards the edges, and opens with the next session in the middle, or the last
 * one when none is planned; 다음 회차 brings it back there, from another season
 * too. On a narrow screen the presenters scroll sideways beside the session
 * numbers, which stay.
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
  const rows = sessions.toSorted(asHeld);
  const opening = openingRow(rows, next, now);
  const { scroller, body, frame, hidden, onScroll, showFocus } = useRowWindow(
    opening?.id,
    marked && `${marked}-row`,
  );
  const columns = presenterColumns(rows);
  const slot = nameSlot(rows);
  // The rows' buttons have a column of their own at the right: the viewer's uploads, only in a
  // season they present in, and the pencils of those who edit.
  const buttons =
    Boolean(manage) || rows.some((session) => session.talks.some((talk) => talk.mine));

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
                <ScheduleRow
                  key={session.id}
                  session={session}
                  columns={columns}
                  slot={slot}
                  now={now}
                  viewer={viewer}
                  next={session.id === next?.id}
                  opening={session.id === opening?.id}
                  buttons={buttons}
                  onUpload={onUpload}
                  onEdit={manage && (() => manage.edit(session))}
                />
              ))}
            </tbody>
          </table>
        </div>
        {frame ? (
          <>
            <EdgeFade edge="top" style={{ top: frame.head }} shown={hidden.above} />
            <EdgeFade edge="bottom" style={{ bottom: 0 }} shown={hidden.below} />
            {/* Beside the buttons' column, that column's own fade does this. */}
            <div className={clsx("contents", buttons && "sm:hidden")}>
              <EdgeFade edge="right" head={frame.head} shown={hidden.right} />
            </div>
          </>
        ) : null}
      </div>
    </SeasonPart>
  );
}

/** A column's heading, which stays at the top. */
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
