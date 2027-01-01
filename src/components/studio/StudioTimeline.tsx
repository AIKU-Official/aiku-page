"use client";

import clsx from "clsx";
import { type MouseEvent, useMemo, useState } from "react";

import { ManageButton } from "@/components/edit/ManageButton";
import { type CursorPoint, CursorTip, useCursorPoint } from "@/components/ui/CursorTip";
import { RoundButton } from "@/components/ui/RoundButton";
import { StepButton } from "@/components/ui/StepButton";
import { useCan } from "@/lib/ops/client";
import {
  calendarDays,
  dayIndex,
  eventDays,
  eventHref,
  lanesFor,
  stackedLines,
} from "@/lib/studio/dashboard-calendar";
import type { SeasonDays } from "@/lib/seasons/types";
import { programOfKind, type ProgramSlug } from "@/lib/studio/programs";
import { isOver } from "@/lib/studio/timeline";
import type { StudioEvent } from "@/lib/studio/types";
import { dayDistance } from "@/lib/time/days";

import { CalendarSubscribe } from "./CalendarSubscribe";
import { SessionEditor } from "./edit/SessionEditor";
import { EventPill } from "./EventPill";
import { SeasonTicker } from "./SeasonTicker";
import { TimelineDays } from "./TimelineDays";
import { useTimelineView } from "./use-timeline-view";

/** In px: the room above and below a lane's entries, and between two of its lines. */
const LANE_PADDING = 10;
const LINE_GAP = 6;

/** What the days pass under beside the lane names. */
const FADE =
  "after:pointer-events-none after:absolute after:inset-y-0 after:left-full after:w-10 after:bg-linear-to-r after:from-surface after:to-transparent";

/**
 * The current season and the months ahead as one scrolling timeline: days across (past days greyed,
 * today marked), one lane per program, each entry a bar over its days, on a line of its own where they share a day. It
 * opens with today first, right beside the lane names, and 오늘 comes back there; the lane names stay put while the days scroll
 * under a fade. Hovering an entry shows it beside the cursor; clicking a
 * session opens it on its program's page. Those who may edit the calendar add an
 * entry beside its name, and open any that has no page of its own to change it.
 */
export function StudioTimeline({
  events,
  seasons,
  programs,
  today,
  onEdited,
}: {
  events: StudioEvent[];
  /** Every stored season, for the calendar's corner. */
  seasons: SeasonDays[];
  programs: readonly ProgramSlug[];
  today: string;
  /** Reads the calendar again after an entry was added, changed or deleted. */
  onEdited: () => Promise<void>;
}) {
  const edits = useCan()("sessions:write");
  // The entry being edited, or a new one.
  const [editing, setEditing] = useState<StudioEvent | "new" | null>(null);
  // Program sessions are edited on their own page, which their entry leads to.
  const editable = (event: StudioEvent) =>
    edits && event.session && programOfKind(event.kind) === null;
  const lanes = useMemo(
    () =>
      lanesFor(programs, events).map((lane) => {
        const held = events.filter((event) => lane.holds(event));
        return { ...lane, events: held, ...stackedLines(held) };
      }),
    [programs, events],
  );
  // One array, so the season ticker's scroll listener is not re-attached on every hover.
  const days = useMemo(() => calendarDays(events, today), [events, today]);
  const { scroller, size, showToday, scrollWeeks } = useTimelineView(dayIndex(days, today));

  // A lane is as tall as its lines: each further one adds a bar and the gap between two.
  const step = size.row - LANE_PADDING * 2 + LINE_GAP;
  const laneHeight = (lines: number) => size.row + (lines - 1) * step;

  const { point, follow, hide } = useCursorPoint();
  const [hovered, setHovered] = useState<StudioEvent | null>(null);
  const showTip = (event: StudioEvent) => (mouse: MouseEvent) => {
    setHovered(event);
    follow(mouse);
  };
  const hideTip = () => {
    setHovered(null);
    hide();
  };

  return (
    <section className="grid gap-4" aria-labelledby="studio-timeline">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-1">
          <h2 id="studio-timeline" className="text-heading text-ink">
            일정
          </h2>
          {edits ? (
            <ManageButton kind="add" label="일정 추가" onClick={() => setEditing("new")} />
          ) : null}
        </div>
        <div className="flex items-center gap-1">
          <CalendarSubscribe />
          <StepButton to="previous" label="이전 주" onClick={() => scrollWeeks(-1)} />
          <RoundButton onClick={() => showToday()}>오늘</RoundButton>
          <StepButton to="next" label="다음 주" onClick={() => scrollWeeks(1)} />
        </div>
      </div>

      {/* Its own stacking layer: the sticky lane names (z-20) stay under the site header and its phone menu. */}
      <div
        ref={scroller}
        className="isolate [scrollbar-width:none] overflow-x-auto overscroll-x-contain rounded-card border border-line bg-surface"
      >
        <div
          className="relative grid w-max"
          style={{
            gridTemplateColumns: `minmax(${size.label}px, max-content) repeat(${days.length}, ${size.day}px)`,
            gridTemplateRows: `auto ${lanes.map((lane) => `${laneHeight(lane.lines)}px`).join(" ")}`,
          }}
        >
          <TimelineDays days={days} events={events} today={today} lanes={lanes.length} />

          {/* Lane names and the corner stay at the left; the days, and even an open
              bar (EventPill, z-10), pass under them and a fade. */}
          <div
            className={clsx(
              "sticky left-0 z-20 flex items-center justify-center border-b border-line bg-surface",
              FADE,
            )}
            style={{ gridRow: 1, gridColumn: 1 }}
          >
            <SeasonTicker scroller={scroller} days={days} seasons={seasons} dayWidth={size.day} />
          </div>
          {lanes.map((lane, row) => (
            <div
              key={lane.label}
              className={clsx(
                "sticky left-0 z-20 flex min-w-0 items-center gap-2 bg-surface px-5 text-label font-semibold text-body max-sm:px-3",
                row < lanes.length - 1 && "border-b border-soft-line",
                FADE,
              )}
              style={{ gridRow: row + 2, gridColumn: 1 }}
            >
              <span
                className={clsx("size-2 shrink-0 rounded-full", lane.accent)}
                aria-hidden="true"
              />
              <span className="whitespace-nowrap">{lane.label}</span>
            </div>
          ))}

          {lanes.map((lane, row) =>
            lane.events.map((event) => {
              const line = lane.lineOf.get(event.id) ?? 0;
              return (
                <EventPill
                  key={event.id}
                  label={event.title}
                  description={`${event.kindLabel} ${event.title}, ${eventDays(event)}`}
                  href={editable(event) ? null : eventHref(event)}
                  onOpen={editable(event) ? () => setEditing(event) : undefined}
                  tone={lane.tone}
                  faded={isOver(event, today)}
                  style={{
                    gridRow: row + 2,
                    gridColumn: `${dayIndex(days, event.date) + 2} / ${dayIndex(days, event.until ?? event.date) + 3}`,
                    marginTop: LANE_PADDING + line * step,
                    marginBottom: LANE_PADDING + (lane.lines - 1 - line) * step,
                  }}
                  onMouseEnter={showTip(event)}
                  onMouseMove={follow}
                  onMouseLeave={hideTip}
                />
              );
            }),
          )}
        </div>
      </div>

      {point && hovered ? (
        <EventTip
          event={hovered}
          point={point}
          today={today}
          hint={editable(hovered) ? "클릭하여 수정" : eventHref(hovered) ? "클릭하여 보기" : null}
        />
      ) : null}
      {editing ? (
        <SessionEditor
          session={editing === "new" ? null : { ...editing, number: null }}
          onSaved={onEdited}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </section>
  );
}

/** An entry's details beside the cursor, and what a click does with it (`hint`). */
function EventTip({
  event,
  point,
  today,
  hint,
}: {
  event: StudioEvent;
  point: CursorPoint;
  today: string;
  hint: string | null;
}) {
  return (
    <CursorTip point={point} className="grid w-[260px] gap-1">
      <span className="text-label font-semibold text-muted">{event.kindLabel}</span>
      <span className="font-semibold text-ink">
        {event.title}
        {event.note ? <span className="font-normal text-muted"> · {event.note}</span> : null}
      </span>
      <span className="text-small text-body tabular-nums">{eventDays(event)}</span>
      <span className="text-label text-muted">
        {dayDistance(event.date, today, event.until)}
        {hint ? ` · ${hint}` : ""}
      </span>
    </CursorTip>
  );
}
