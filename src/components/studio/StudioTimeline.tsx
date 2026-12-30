"use client";

import clsx from "clsx";
import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type MouseEvent,
} from "react";

import type { StudioEvent } from "@/lib/studio/load-events";
import { CursorTip, useCursorPoint } from "@/components/ui/CursorTip";
import { ManageButton } from "@/components/edit/ManageButton";
import { SessionEditor } from "@/components/studio/edit/SessionEditor";
import { CalendarSubscribe } from "@/components/studio/CalendarSubscribe";
import { EventPill } from "@/components/studio/EventPill";
import { RoundButton } from "@/components/studio/RoundButton";
import { SeasonTicker } from "@/components/studio/SeasonTicker";
import { StepButton } from "@/components/ui/StepButton";
import { formatDay } from "@/lib/activity/calendar";
import { useCan } from "@/lib/ops/client";
import {
  dashboardLabel,
  programHref,
  programOfKind,
  PROGRAMS,
  type ProgramSlug,
} from "@/lib/studio/programs";
import { PHONE_QUERY } from "@/lib/ui/viewport";
import {
  addDays,
  dayDistance,
  monthEnd,
  sessionAnchor,
  timelineDays,
  weekStart,
} from "@/lib/studio/timeline";

type Lane = {
  holds: (event: StudioEvent) => boolean;
  label: string;
  tone: string;
  accent: string;
};

const EVENT_TONE = {
  tone: "bg-violet-100 text-violet-800 border-violet-800/20",
  accent: "bg-violet-800/60",
};

// One lane per program the member's Dashboard shows, in the order a week runs,
// then Networking Day, Others for whatever has no lane of its own (AIKUTHON,
// Conference), and the university's dates and notices. Networking Day and
// Others are there only when they have an entry.
const lanesFor = (programs: readonly ProgramSlug[], events: StudioEvent[]): Lane[] => {
  const programLanes: Lane[] = programs.map((slug) => ({
    holds: (event) => event.kind === PROGRAMS[slug].kind,
    label: dashboardLabel(slug, programs),
    tone: PROGRAMS[slug].tone.chip,
    accent: PROGRAMS[slug].tone.accent,
  }));
  const networking: Lane = {
    holds: (event) => event.program === "networkingday",
    label: "Networking Day",
    ...EVENT_TONE,
  };
  const calendarLanes: Lane[] = [
    {
      holds: (event) => event.kind === "academic" || event.kind === "holiday",
      label: "학사일정",
      tone: "bg-danger-soft text-danger border-danger/20",
      accent: "bg-danger/60",
    },
    {
      holds: (event) => event.kind === "notice",
      label: "공지",
      tone: "bg-gray-100 text-gray-800 border-gray-800/20",
      accent: "bg-gray-800/60",
    },
  ];
  const named = [...programLanes, networking, ...calendarLanes];
  const others: Lane = {
    holds: (event) => !named.some((lane) => lane.holds(event)),
    label: "Others",
    ...EVENT_TONE,
  };
  return [
    ...programLanes,
    ...[networking, others].filter((lane) => events.some(lane.holds)),
    ...calendarLanes,
  ];
};
const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];
const DAY_WIDTH = 76; // px: room for "16회" or a short title on one day
/** Room before today when the timeline opens on it, so its mark is not under the fade. */
const TODAY_INSET = 24;
// The lane names' column is at least this wide and grows to fit the longest
// name, so none is ever cut short. Narrower on phones, so more days fit.
const LABEL_WIDTH = 140;
const PHONE_LABEL_WIDTH = 96;
const ROW_HEIGHT = 56;
const DAY_MS = 86_400_000;

const subscribePhone = (change: () => void) => {
  const query = window.matchMedia(PHONE_QUERY);
  query.addEventListener("change", change);
  return () => query.removeEventListener("change", change);
};

/** Where an entry leads: its session on the program's page, AIKUTHON's page, or nowhere. */
function hrefOf(event: StudioEvent) {
  const program = (Object.keys(PROGRAMS) as ProgramSlug[]).find(
    (slug) => PROGRAMS[slug].kind === event.kind,
  );
  if (program) return `${programHref(program, event.season)}#${sessionAnchor(event.date)}`;
  if (event.program === "aikuthon") return "/aikuthon";
  return null;
}

/**
 * The current season and the months ahead as one scrolling timeline: days across (past days greyed,
 * today marked), one lane per program, each entry a bar over its days. It
 * opens with today first, right beside the lane names, and 오늘 comes back there; the lane names stay put while the days scroll
 * under a fade. Hovering an entry shows it beside the cursor; clicking a
 * session opens it on its program's page. Those who may edit the calendar add an
 * entry beside its name, and open any that has no page of its own to change it.
 */
export function StudioTimeline({
  events,
  programs,
  today,
  onEdited,
}: {
  events: StudioEvent[];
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
  const lanes = useMemo(() => lanesFor(programs, events), [programs, events]);
  const scroller = useRef<HTMLDivElement>(null);
  const { point, follow, hide } = useCursorPoint();
  const [hovered, setHovered] = useState<StudioEvent | null>(null);

  // From the week of the first entry (the season's start) on.
  const first = weekStart(events.reduce((min, e) => (e.date < min ? e.date : min), today));
  // To the last entry, and at least to the end of the month four months ahead.
  const last = events.reduce(
    (max, e) => ((e.until ?? e.date) > max ? (e.until ?? e.date) : max),
    monthEnd(today, 4),
  );
  const weeks = Math.floor((Date.parse(last) - Date.parse(first)) / DAY_MS / 7) + 1;
  // One array per range, so the season ticker's scroll listener is not re-attached on every hover.
  const days = useMemo(() => timelineDays(first, weeks * 7), [first, weeks]);
  const phone = useSyncExternalStore(
    subscribePhone,
    () => window.matchMedia(PHONE_QUERY).matches,
    () => false,
  );
  const labelWidth = phone ? PHONE_LABEL_WIDTH : LABEL_WIDTH;
  const column = (iso: string) => days.findIndex((day) => day.iso === iso);
  // Grid line where the past ends: today's column, or past the last day if all are past.
  const pastEnd =
    column(today) >= 0 ? column(today) + 2 : today > days.at(-1)!.iso ? days.length + 2 : 2;
  // Every day a public holiday covers, for the header's colour.
  const holidays = new Set(
    events
      .filter((event) => event.kind === "holiday")
      .flatMap((event) =>
        timelineDays(
          event.date,
          Math.round((Date.parse(event.until ?? event.date) - Date.parse(event.date)) / DAY_MS) + 1,
        ).map((day) => day.iso),
      ),
  );

  // Today is the first day in view on every screen, just clear of the fade beside the lane names;
  // what shows of the day before is only the end of its wash, under that fade.
  const showToday = (behavior: ScrollBehavior = "smooth") =>
    scroller.current?.scrollTo({
      left: Math.max(0, column(today) * DAY_WIDTH - TODAY_INSET),
      behavior,
    });
  const scrollWeeks = (count: number) =>
    scroller.current?.scrollBy({ left: count * 7 * DAY_WIDTH, behavior: "smooth" });

  useLayoutEffect(() => {
    // Once, on opening; the member scrolls from there.
    showToday("instant");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const showTip = (event: StudioEvent) => (mouse: MouseEvent) => {
    setHovered(event);
    follow(mouse);
  };
  const hideTip = () => {
    setHovered(null);
    hide();
  };
  const fade =
    "after:pointer-events-none after:absolute after:inset-y-0 after:left-full after:w-10 after:bg-linear-to-r after:from-surface after:to-transparent";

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
        className="isolate overflow-x-auto overscroll-x-contain rounded-card border border-line bg-surface"
      >
        <div
          className="relative grid w-max"
          style={{
            gridTemplateColumns: `minmax(${labelWidth}px, max-content) repeat(${days.length}, ${DAY_WIDTH}px)`,
            gridTemplateRows: `auto repeat(${lanes.length}, ${ROW_HEIGHT}px)`,
          }}
        >
          {/* Under the lanes, in greys only so the programs' colours stay the
              only colour: past days washed darker, a rule at each week,
              a hairline under each lane, and today as a thin dark line. */}
          {days.map((day, i) => (
            <div
              key={`bg-${day.iso}`}
              aria-hidden="true"
              className={clsx(
                // Rules a step darker over the past wash, so they stay one with it.
                day.weekday === 1 &&
                  (day.iso < today ? "border-l border-past-line" : "border-l border-soft-line"),
                // The wash fades out over the last day before today rather than stopping at a line.
                day.iso < addDays(today, -1) && "bg-past",
                day.iso === addDays(today, -1) && "bg-linear-to-r from-past to-transparent",
              )}
              style={{ gridRow: `2 / ${lanes.length + 2}`, gridColumn: i + 2 }}
            />
          ))}
          {lanes.slice(0, -1).map((lane, row) => (
            <div
              key={`rule-${lane.label}`}
              aria-hidden="true"
              className="border-b border-soft-line"
              style={{ gridRow: row + 2, gridColumn: `1 / ${days.length + 2}` }}
            />
          ))}
          {/* Over the past wash the lane hairlines are a step darker, fading
              back to the light rule over the day before today as the wash does. */}
          {pastEnd > 2
            ? lanes
                .slice(0, -1)
                .flatMap((lane, row) => [
                  pastEnd > 3 ? (
                    <div
                      key={`past-rule-${lane.label}`}
                      aria-hidden="true"
                      className="h-px self-end bg-past-line"
                      style={{ gridRow: row + 2, gridColumn: `2 / ${pastEnd - 1}` }}
                    />
                  ) : null,
                  <div
                    key={`past-fade-${lane.label}`}
                    aria-hidden="true"
                    className="h-px self-end bg-linear-to-r from-past-line to-transparent"
                    style={{ gridRow: row + 2, gridColumn: pastEnd - 1 }}
                  />,
                ])
            : null}
          {column(today) >= 0 ? (
            <div
              aria-hidden="true"
              className="pointer-events-none z-1 flex justify-center"
              style={{ gridRow: `2 / ${lanes.length + 2}`, gridColumn: column(today) + 2 }}
            >
              <div className="w-px bg-ink/45" />
            </div>
          ) : null}

          {/* Day header: the month on its first day, weekday, date. Sundays and
              holidays in the site's red, Saturdays in its deep sky, both soft;
              past days a step fainter. */}
          {days.map((day, i) => {
            const tone =
              day.weekday === 0 || holidays.has(day.iso)
                ? "text-danger"
                : day.weekday === 6
                  ? "text-sky-800"
                  : null;
            const past = day.iso < today;
            return (
              <div
                key={`day-${day.iso}`}
                className="grid justify-items-center gap-0.5 border-b border-line pt-3 pb-2.5 text-[0.6875rem] tabular-nums"
                style={{ gridRow: 1, gridColumn: i + 2 }}
              >
                <span className="h-3.5 font-semibold text-body">
                  {day.monthStart || i === 0 ? `${Number(day.iso.slice(5, 7))}월` : ""}
                </span>
                <span className={clsx(tone ?? "text-muted", past ? "opacity-45" : "opacity-75")}>
                  {WEEKDAYS[day.weekday]}
                </span>
                <span
                  className={clsx(
                    "inline-flex size-6 items-center justify-center rounded-full text-small font-semibold",
                    day.iso === today
                      ? "bg-ink text-surface"
                      : clsx(
                          tone ?? (past ? "text-muted" : "text-ink"),
                          tone && (past ? "opacity-50" : "opacity-85"),
                        ),
                  )}
                >
                  {day.day}
                </span>
              </div>
            );
          })}

          {/* Lane names and the corner stay at the left; the days, and even an open
              bar (EventPill, z-10), pass under them and a fade. */}
          <div
            className={clsx(
              "sticky left-0 z-20 flex items-center justify-center border-b border-line bg-surface",
              fade,
            )}
            style={{ gridRow: 1, gridColumn: 1 }}
          >
            <SeasonTicker scroller={scroller} days={days} dayWidth={DAY_WIDTH} />
          </div>
          {lanes.map((lane, row) => (
            <div
              key={lane.label}
              className={clsx(
                "sticky left-0 z-20 flex min-w-0 items-center gap-2 bg-surface px-5 text-label font-semibold text-body max-sm:px-3",
                row < lanes.length - 1 && "border-b border-soft-line",
                fade,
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
            events
              .filter((event) => lane.holds(event))
              .map((event) => (
                <EventPill
                  key={event.id}
                  label={event.title}
                  description={`${event.kindLabel} ${event.title}, ${formatDay(event.date)}${event.until ? ` – ${formatDay(event.until)}` : ""}`}
                  href={editable(event) ? null : hrefOf(event)}
                  onOpen={editable(event) ? () => setEditing(event) : undefined}
                  tone={lane.tone}
                  faded={(event.until ?? event.date) < today}
                  style={{
                    gridRow: row + 2,
                    gridColumn: `${column(event.date) + 2} / ${column(event.until ?? event.date) + 3}`,
                  }}
                  onMouseEnter={showTip(event)}
                  onMouseMove={follow}
                  onMouseLeave={hideTip}
                />
              )),
          )}
        </div>
      </div>

      {point && hovered ? (
        <CursorTip point={point} className="grid w-[260px] gap-1">
          <span className="text-label font-semibold text-muted">{hovered.kindLabel}</span>
          <span className="font-semibold text-ink">
            {hovered.title}
            {hovered.note ? (
              <span className="font-normal text-muted"> · {hovered.note}</span>
            ) : null}
          </span>
          <span className="text-small text-body tabular-nums">
            {formatDay(hovered.date)}
            {hovered.until ? ` – ${formatDay(hovered.until)}` : ""}
          </span>
          <span className="text-label text-muted">
            {dayDistance(hovered.date, today, hovered.until)}
            {editable(hovered) ? " · 클릭하여 수정" : hrefOf(hovered) ? " · 클릭하여 보기" : ""}
          </span>
        </CursorTip>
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
