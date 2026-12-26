"use client";

import clsx from "clsx";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

import { getProgramSessions } from "@/actions/studio";
import { ManageButton } from "@/components/edit/ManageButton";
import { CenterPeek } from "@/components/ui/CenterPeek";
import { EmptyNotice } from "@/components/ui/EmptyNotice";
import { GroupHeading } from "@/components/ui/GroupHeading";
import { ChevronLeftIcon, ChevronRightIcon } from "@/components/ui/icons";
import { useCardPeek } from "@/components/ui/use-card-peek";
import { useCan } from "@/lib/ops/client";
import { newestFirst, parseSeasonName, seasonName } from "@/lib/seasons/name";
import type { ProgramSession } from "@/lib/studio/load-sessions";
import { PROGRAMS, programHref, sessionHref, type ProgramSlug } from "@/lib/studio/programs";
import { editableSession } from "@/lib/studio/session-edits";
import { addDays, sessionAnchor, sessionsSoFar } from "@/lib/studio/timeline";
import { useToday } from "@/lib/studio/use-today";

import { ScheduleEditor } from "./edit/ScheduleEditor";
import { SessionEditor } from "./edit/SessionEditor";
import { OpenedSession } from "./OpenedSession";
import { ProgramSchedule } from "./ProgramSchedule";
import { SeasonPart } from "./SeasonPart";
import { SessionFace } from "./SessionFace";
import { StudioGate } from "./StudioGate";
import { useTalkUpload } from "./TalkUpload";

/**
 * Session cards a row: a Momentum session is wide, one column per track; a
 * Seminar session lists several talks, so two a row keep it from growing
 * long; a DeepIntoDeep lecture is short, so three.
 */
const SESSION_COLUMNS: Record<ProgramSlug, string> = {
  deepintodeep: "grid-cols-3 max-lg:grid-cols-2 max-sm:grid-cols-1",
  "junior-momentum": "grid-cols-1",
  "senior-momentum": "grid-cols-1",
  seminar: "grid-cols-2 max-sm:grid-cols-1",
};

/**
 * One program, one season at a time (?season=26-2, kept in the address so a
 * link can open a season), moved between with arrows beside the season's
 * name; its schedule (not for DeepIntoDeep), then its sessions as cards, newest first.
 */
export function ProgramSessions({ slug }: { slug: ProgramSlug }) {
  return (
    <StudioGate
      load={(token) => getProgramSessions(token, slug)}
      loading="일정을 불러오는 중입니다…"
    >
      {(sessions, member, reload) => (
        <ProgramList slug={slug} sessions={sessions} viewer={member.id} reload={reload} />
      )}
    </StudioGate>
  );
}

function ProgramList({
  slug,
  sessions: loaded,
  viewer,
  reload: readAgain,
}: {
  slug: ProgramSlug;
  sessions: ProgramSession[];
  /** The signed-in member's id. */
  viewer: string;
  reload: () => Promise<void>;
}) {
  const router = useRouter();
  const now = useToday();
  // The sessions as they stand after the member saved their own talk, in the schedule or an opened card.
  const [changed, setChanged] = useState<Record<string, ProgramSession>>({});
  const sessions = loaded.map((session) => changed[session.id] ?? session);
  const change = (session: ProgramSession) =>
    setChanged((all) => ({ ...all, [session.id]: session }));
  const { openForm, form } = useTalkUpload(sessions, change);
  const reload = async () => {
    await readAgain();
    setChanged({});
  };
  const edits = useCan()("sessions:write");
  // What those who run the program are editing: a session, a new one, or a season's schedule.
  const [editing, setEditing] = useState<ProgramSession | "new" | "schedule" | null>(null);
  const params = useSearchParams();
  // The program's seasons, newest first by the seasons table's own order.
  const seasons = [...new Map(sessions.map((s) => [s.season, s.seasonOrder]))]
    .sort((a, b) => a[1] - b[1])
    .map(([name]) => name);
  // ?season= takes any accepted alias (2026-S, 26-S …) and resolves it to the stored name.
  const wanted = params.get("season");
  const parsed = wanted ? parseSeasonName(wanted) : null;
  const wantedName = parsed ? seasonName(parsed.year, parsed.term) : null;
  if (wantedName && !seasons.includes(wantedName) && parsed) {
    seasons.push(wantedName);
    seasons.sort((a, b) => {
      const x = parseSeasonName(a)!;
      const y = parseSeasonName(b)!;
      return newestFirst(x, y);
    });
  }
  // The program's next session, whichever season it is in, and the one to turn
  // to: that one, or the last when none is planned.
  const next = sessions
    .filter((session) => (session.until ?? session.date) >= now)
    .reduce<ProgramSession | null>((a, b) => (a && a.date <= b.date ? a : b), null);
  const target =
    next ?? sessions.reduce<ProgramSession | null>((a, b) => (a && a.date >= b.date ? a : b), null);
  // One season at a time: the one asked for (even with nothing in it yet, so
  // the address and the heading agree), else the one its next session is in.
  const season = wantedName ?? target?.season ?? "";
  const at = seasons.indexOf(season);
  const older = seasons[at + 1];
  const newer = seasons[at - 1];
  // Opened from the calendar at one session (#session-<date>): bring it into
  // view and mark it for a moment. Runs once the sessions are on the page.
  const [marked, setMarked] = useState<string | null>(null);
  useEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    // A session still to come has no card yet: its row in the schedule instead.
    const row = id ? (document.getElementById(id) ?? document.getElementById(`${id}-row`)) : null;
    if (!row) return;
    row.scrollIntoView({ block: "center" });
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the hash is only known in the browser
    setMarked(id);
    const timer = window.setTimeout(() => setMarked(null), 4000);
    return () => window.clearTimeout(timer);
  }, []);

  const choose = (name: string) => router.replace(programHref(slug, name), { scroll: false });

  const inSeason = sessions.filter((session) => session.season === season);
  // New sessions go on from the season's last one.
  const last = inSeason.reduce<ProgramSession | null>(
    (a, b) => (a && (a.number ?? 0) >= (b.number ?? 0) ? a : b),
    null,
  );
  const add = edits ? (
    <ManageButton kind="add" label="회차 추가" onClick={() => setEditing("new")} />
  ) : null;
  const editor =
    editing === "schedule" ? (
      <ScheduleEditor
        slug={slug}
        season={season}
        onSaved={reload}
        onClose={() => setEditing(null)}
      />
    ) : editing ? (
      <SessionEditor
        session={editing === "new" ? null : editableSession(slug, editing)}
        start={{
          kind: PROGRAMS[slug].kind,
          label: PROGRAMS[slug].label,
          season,
          number: last?.number ? last.number + 1 : undefined,
          date: last ? addDays(last.date, 7) : undefined,
        }}
        onSaved={async ({ season: into }) => {
          await reload();
          if (into && into !== season) choose(into);
        }}
        onClose={() => setEditing(null)}
      />
    ) : null;

  if (!season || !target) {
    return (
      <div className="grid gap-4">
        <EmptyNotice>아직 등록된 일정이 없습니다.</EmptyNotice>
        {add ? <div className="justify-self-end">{add}</div> : null}
        {editor}
      </div>
    );
  }

  return (
    <div className="grid gap-8">
      {[season].map((season) => {
        const rows = inSeason;
        // A schedule lists every session, so the cards stop at the next one; without one
        // (DeepIntoDeep) the cards are the schedule.
        const shown = PROGRAMS[slug].lecture ? rows : sessionsSoFar(rows, now);
        // Cards as in a gallery, one a row on phones.
        const cards = (
          <ol className={clsx("grid gap-4", SESSION_COLUMNS[slug])}>
            {shown.map((session) => (
              <SessionCard
                key={session.id}
                slug={slug}
                session={session}
                now={now}
                marked={marked === sessionAnchor(session.date)}
                onChange={change}
                onEdited={reload}
                edits={edits}
              />
            ))}
          </ol>
        );
        return (
          <section key={season} className="grid gap-6 max-sm:gap-5" aria-label={season}>
            {/* The season's name between arrows in the program's colour (the page's
                accent scope): left for the season before, right for the one after. */}
            <GroupHeading
              title={season}
              count={`${rows.length}회`}
              // Beside the schedule's name where there is one, being the list of sessions.
              action={rows.length && !PROGRAMS[slug].lecture ? null : add}
              marker={
                <SeasonArrow
                  label={older ? `이전 시즌 ${older}` : "이전 시즌 없음"}
                  disabled={!older}
                  onClick={() => older && choose(older)}
                  icon={<ChevronLeftIcon className="size-6" />}
                />
              }
              after={
                <SeasonArrow
                  label={newer ? `다음 시즌 ${newer}` : "다음 시즌 없음"}
                  disabled={!newer}
                  onClick={() => newer && choose(newer)}
                  icon={<ChevronRightIcon className="size-6" />}
                />
              }
            />
            {rows.length === 0 ? (
              <EmptyNotice>이 시즌에는 아직 일정이 없습니다.</EmptyNotice>
            ) : PROGRAMS[slug].lecture ? (
              cards
            ) : (
              // The schedule and the sessions' cards, each under its own name, a rule between them.
              <div className="grid gap-10 divide-y divide-line max-sm:gap-8 [&>*:not(:last-child)]:pb-10 max-sm:[&>*:not(:last-child)]:pb-8">
                <ProgramSchedule
                  slug={slug}
                  season={season}
                  sessions={rows}
                  now={now}
                  viewer={viewer}
                  next={next}
                  target={target}
                  marked={marked}
                  onSeason={choose}
                  onUpload={openForm}
                  manage={
                    edits
                      ? {
                          add: () => setEditing("new"),
                          edit: setEditing,
                          editAll: () => setEditing("schedule"),
                        }
                      : undefined
                  }
                />
                <SeasonPart title="회차">{cards}</SeasonPart>
              </div>
            )}
          </section>
        );
      })}
      {form}
      {editor}
    </div>
  );
}

/** Padding of a session card, and of the card's face at the start of the panel, so one turns into the other. */
const cardPadding = "p-5 max-sm:p-4";
const cardGrid = "grid grid-cols-1 content-start gap-4";

/**
 * One session as a card. Where the program's sessions open (PROGRAMS
 * .sessionPage: Seminar, Momentum), the card unfolds into the session, a panel
 * wider than the site's others since its talks need the room; phones open the
 * session's own page, as project and member cards do. DeepIntoDeep's cards
 * open nothing for now, except for those who edit them, in the panel alone.
 */
function SessionCard({
  slug,
  session,
  now,
  marked,
  onChange,
  onEdited,
  edits,
}: {
  slug: ProgramSlug;
  session: ProgramSession;
  now: string;
  marked: boolean;
  /** The session as it stands after the member changed their talk in the panel. */
  onChange: (session: ProgramSession) => void;
  /** Reads the list again after an editor in the panel saved. */
  onEdited: () => Promise<void>;
  /** The member may edit the program's sessions. */
  edits: boolean;
}) {
  const { sessionPage } = PROGRAMS[slug];
  const opens = sessionPage || edits;
  const href = sessionPage ? sessionHref(slug, session.id) : null;
  const { card, open, size, origin, openCard, close } = useCardPeek<HTMLLIElement>(href);
  return (
    <>
      <li
        ref={card}
        id={sessionAnchor(session.date)}
        className={clsx(
          // One column at the card's own width, so a long title or keyword wraps or is cut short
          // rather than pushing the date and the download buttons out of the card.
          "relative rounded-card border bg-surface transition-[translate,box-shadow,background-color,border-color] duration-200",
          cardGrid,
          cardPadding,
          opens &&
            "hover:-translate-y-1 hover:shadow-[0_14px_36px_rgb(29_29_29/0.09)] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-green-500",
          marked
            ? "border-green-400 bg-green-50 duration-700"
            : clsx("border-line", opens && "hover:border-line-strong"),
          // While open, the panel is this card: the original steps out of view.
          open && "invisible",
        )}
      >
        <SessionFace
          slug={slug}
          session={session}
          now={now}
          onOpen={opens ? openCard : undefined}
        />
      </li>

      {open ? (
        <CenterPeek
          label={`${session.season} ${PROGRAMS[slug].label} ${session.title}`}
          onClose={close}
          origin={origin}
          expandHref={href ?? undefined}
          expandable={sessionPage}
          width={sessionPage ? "max-w-[1240px]" : "max-w-[720px]"}
          // At the end of <body> the panel is outside the page's accent scope, so it takes its own.
          className={clsx(
            PROGRAMS[slug].tone.scope,
            "relative border border-line p-10 max-lg:p-8 max-sm:p-5 max-sm:pt-14",
            sessionPage && "min-h-[min(60dvh,34rem)]",
          )}
        >
          {/* The card as it was, there at the start so the panel begins as the card, then faded out. */}
          {size ? (
            <div
              data-peek-origin-only
              inert
              style={size}
              className={clsx(
                "pointer-events-none absolute -top-px -left-px border border-transparent",
                cardGrid,
                cardPadding,
              )}
            >
              <SessionFace slug={slug} session={session} now={now} />
            </div>
          ) : null}
          <article data-peek-panel-only className={cardGrid}>
            <OpenedSession
              slug={slug}
              session={session}
              now={now}
              onChange={onChange}
              onEdited={onEdited}
              peek
            />
          </article>
        </CenterPeek>
      ) : null}
    </>
  );
}

/** An arrow beside the season's name, in the page's accent colour. */
function SeasonArrow({
  label,
  disabled,
  onClick,
  icon,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  icon: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="inline-flex size-10 items-center justify-center rounded-full text-green-700 transition-colors hover:bg-green-100 disabled:pointer-events-none disabled:text-line-strong"
    >
      {icon}
    </button>
  );
}
