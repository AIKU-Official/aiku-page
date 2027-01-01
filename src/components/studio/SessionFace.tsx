"use client";

import clsx from "clsx";
import type { CSSProperties, ReactNode } from "react";

import { GroupHeading } from "@/components/ui/GroupHeading";
import { Pill } from "@/components/ui/Pill";
import { PROGRAMS, programShortLabel, type ProgramSlug } from "@/lib/studio/programs";
import { presentersWrite } from "@/lib/studio/session-page";
import { isOver } from "@/lib/studio/timeline";
import { talksIn } from "@/lib/studio/tracks";
import type { ProgramSession, ProgramTalk, ProgramTrack } from "@/lib/studio/types";
import { formatDay } from "@/lib/time/days";

import { TalkList } from "./TalkList";

/**
 * What a session shows at a glance: its number and date, then its talks. A
 * lecture (PROGRAMS.lecture: DeepIntoDeep) shows its topic and lecturer; talks
 * show who gave them, then their title. A session whose run has tracks
 * (Momentum) puts each track in its own column on a card, in the run's order,
 * so it grows sideways rather than down. The card and the session's own page
 * both render this; with `onOpen` the number is a button whose click layer
 * covers the whole card. `opened` is the session unfolded from its card or on its own page, where there is
 * room to read: its number, names and titles are larger there, with each
 * presenter's tags, and the talks of a run with tracks are those of `track`,
 * or all of them under a heading per track; `picker` goes between the number
 * and the talks (the choice of track).
 * The signed-in member's own talk has its name in the program's colour, as in
 * the schedule, and opened it stands on a tint of it.
 * `aside` may put something on the right of a talk in place of its slides
 * (the presenter's own button to fill it in), and `manage` beside whatever is
 * there; `action` stands by the opened session's day.
 */
export function SessionFace({
  slug,
  session,
  now,
  onOpen,
  opened = false,
  track = null,
  picker,
  aside,
  manage,
  action,
  as: Name = "span",
}: {
  slug: ProgramSlug;
  session: ProgramSession;
  now: string;
  onOpen?: () => void;
  opened?: boolean;
  /** Opened: the id of the track whose talks are shown; null for all. */
  track?: string | null;
  picker?: ReactNode;
  aside?: (talk: ProgramTalk) => ReactNode;
  manage?: (talk: ProgramTalk) => ReactNode;
  action?: ReactNode;
  /** What the session's name is: a heading where the session is opened. */
  as?: "h1" | "h2" | "span";
}) {
  const upcoming = session.date > now;
  // On a card, a talk whose slides its presenter has yet to upload is marked, as
  // a reminder: only until the session's day is over.
  const awaited = !opened && presentersWrite(session) && !isOver(session, now);
  const list = (talks: ProgramTalk[]) => (
    <TalkList
      talks={talks}
      lecture={PROGRAMS[slug].lecture}
      opened={opened}
      awaited={awaited}
      aside={aside}
      manage={manage}
    />
  );
  const chosen = session.tracks.find((row) => row.id === track);
  // The remark of an opened session, after its day; on a card it is beside the number.
  const remark = opened ? session.note : null;
  // On one line with what it comes after, so it never wraps to a line of its own.
  const pencil = action ? (
    <span className="-my-2 ml-1 inline-flex align-middle">{action}</span>
  ) : null;

  return (
    <>
      {/* Opened: a larger number with its date small beside it, and room below; on a card the date sits on the right. */}
      <div
        className={clsx(
          "flex items-baseline gap-3",
          opened ? "mb-5 flex-wrap gap-y-1 max-sm:mb-3" : "justify-between",
        )}
      >
        <Name
          className={clsx(
            "font-bold text-ink tabular-nums",
            opened ? "text-title leading-tight" : "text-subheading",
          )}
        >
          {onOpen ? (
            <button
              type="button"
              onClick={onOpen}
              className="cursor-pointer font-[inherit] after:absolute after:inset-0 after:rounded-card focus-visible:outline-none"
            >
              {session.title}
            </button>
          ) : opened ? (
            // On its own page the session is named with its program: "Seminar 12회", "Momentum 3회".
            `${programShortLabel(slug)} ${session.title}`
          ) : (
            session.title
          )}
          {session.note && !opened ? (
            <span className="ml-2 text-small font-medium text-muted">{session.note}</span>
          ) : null}
        </Name>
        <span
          className={clsx(
            "text-small whitespace-nowrap tabular-nums",
            upcoming || opened ? "text-muted" : "text-body",
          )}
        >
          {formatDay(session.date)}
          {session.date === now ? (
            <Pill tone="bg-ink text-surface" className="ml-2">
              오늘
            </Pill>
          ) : null}
          {remark ? null : pencil}
        </span>
        {remark ? (
          <span className="text-small font-medium text-muted">
            · {remark}
            {pencil}
          </span>
        ) : null}
      </div>

      {picker}

      {session.talks.length === 0 ? (
        <p className="text-small text-muted">
          {upcoming ? "발표가 확정되지 않았습니다." : "발표 기록이 없습니다."}
        </p>
      ) : !session.tracks.length ? (
        list(session.talks)
      ) : !opened ? (
        // One column per track of the run, in the run's order, side by side;
        // stacked on narrower screens (an inline grid template would override
        // the stacking class, so a variable). A track with no talk this time
        // keeps its place without a label.
        <div
          className="grid grid-cols-[repeat(var(--tracks),minmax(0,1fr))] gap-5 max-lg:grid-cols-1"
          style={{ "--tracks": session.tracks.length } as CSSProperties}
        >
          {session.tracks.map((row) => {
            const talks = talksIn(session, row.id);
            return (
              <div
                key={row.id}
                className={clsx(
                  "grid grid-cols-1 content-start gap-3",
                  !talks.length && "max-lg:hidden",
                )}
              >
                {talks.length ? <TrackLabel track={row} /> : null}
                {list(talks)}
              </div>
            );
          })}
        </div>
      ) : chosen ? (
        // Opened at one track: its talks alone, as a Seminar lists its talks.
        talksIn(session, chosen.id).length ? (
          list(talksIn(session, chosen.id))
        ) : (
          <p className="text-small text-muted">이 회차에는 {chosen.label} 발표가 없습니다.</p>
        )
      ) : (
        // Opened at every track: each track's talks under the heading every list
        // on the site uses for its groups (name, count, rule), one track after another.
        <div className="grid grid-cols-1 gap-14 max-sm:gap-10">
          {session.tracks
            .map((row) => ({ ...row, talks: talksIn(session, row.id) }))
            .filter((row) => row.talks.length)
            .map((row) => (
              <section key={row.id} aria-label={row.name} className="grid grid-cols-1 gap-6">
                <GroupHeading
                  title={<span title={row.name}>{row.label}</span>}
                  count={`${row.talks.length}개 발표`}
                />
                {list(row.talks)}
              </section>
            ))}
        </div>
      )}
    </>
  );
}

/** A track's short name as a label, its full name on hover. */
function TrackLabel({ track }: { track: ProgramTrack }) {
  return (
    <Pill tone="bg-green-100 text-green-800" className="w-fit font-semibold">
      <span title={track.name}>{track.label}</span>
    </Pill>
  );
}
