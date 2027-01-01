"use client";

import clsx from "clsx";
import { useRouter, useSearchParams } from "next/navigation";
import { type ReactNode, useState } from "react";

import { getProgramSessions } from "@/actions/studio";
import { ManageButton } from "@/components/edit/ManageButton";
import { EmptyNotice } from "@/components/ui/EmptyNotice";
import { GroupHeading } from "@/components/ui/GroupHeading";
import { ChevronLeftIcon, ChevronRightIcon } from "@/components/ui/icons";
import { useCan } from "@/lib/ops/client";
import { programSeason, sessionToAdd } from "@/lib/studio/program-page";
import { programHref, PROGRAMS, type ProgramSlug } from "@/lib/studio/programs";
import { editableSession } from "@/lib/studio/session-edits";
import { sessionAnchor, sessionsSoFar } from "@/lib/studio/timeline";
import type { ProgramSession } from "@/lib/studio/types";
import { useToday } from "@/lib/time/use-today";

import { ScheduleEditor } from "./edit/ScheduleEditor";
import { SessionEditor } from "./edit/SessionEditor";
import { ProgramSchedule } from "./ProgramSchedule";
import { SeasonPart } from "./SeasonPart";
import { SessionCard } from "./SessionCard";
import { StudioGate } from "./StudioGate";
import { useTalkUpload } from "./TalkUpload";
import { useChangedSessions } from "./use-changed-sessions";
import { useMarkedSession } from "./use-marked-session";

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
  reload,
}: {
  slug: ProgramSlug;
  sessions: ProgramSession[];
  /** The signed-in member's id. */
  viewer: string;
  reload: () => Promise<void>;
}) {
  const router = useRouter();
  const now = useToday();
  const { sessions, change } = useChangedSessions(loaded);
  const { openForm, form } = useTalkUpload(sessions, change);
  const edits = useCan()("sessions:write");
  // What those who run the program are editing: a session, a new one, or the season's schedule.
  const [editing, setEditing] = useState<ProgramSession | "new" | "schedule" | null>(null);
  const shown = programSeason(sessions, useSearchParams().get("season"), now);
  const { season, older, newer, next, target, sessions: rows } = shown;
  const marked = useMarkedSession();

  const choose = (name: string) => router.replace(programHref(slug, name), { scroll: false });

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
        start={sessionToAdd(slug, shown)}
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
        <div className="flex items-center gap-2">
          <h2 className="text-heading text-ink">일정</h2>
          {add}
        </div>
        <EmptyNotice>등록된 일정이 없습니다.</EmptyNotice>
        {editor}
      </div>
    );
  }

  const { lecture } = PROGRAMS[slug];
  // Cards as in a gallery, one a row on phones. A schedule lists every session, so the cards
  // stop at the next one; without one (DeepIntoDeep) the cards are the schedule.
  const cards = (
    <ol className={clsx("grid gap-4", SESSION_COLUMNS[slug])}>
      {(lecture ? rows : sessionsSoFar(rows, now)).map((session) => (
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
    <div className="grid gap-8">
      {/* A season of its own by its key: the schedule of another one opens anew, at its own row. */}
      <section key={season} className="grid gap-6 max-sm:gap-5" aria-label={season}>
        {/* The season's name between arrows in the program's colour (the page's
            accent scope): left for the season before, right for the one after. */}
        <GroupHeading
          title={season}
          count={`${rows.length}회`}
          // Beside the schedule's name where there is one, being the list of sessions.
          action={rows.length && !lecture ? null : add}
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
          <EmptyNotice>이 시즌에는 등록된 일정이 없습니다.</EmptyNotice>
        ) : lecture ? (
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
      {form}
      {editor}
    </div>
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
