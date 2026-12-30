"use client";

import clsx from "clsx";
import type { CSSProperties, ReactNode } from "react";

import { MemberTags } from "@/components/members/MemberTags";
import { MemberSigns } from "@/components/members/RoleSigns";
import { PersonName } from "@/components/projects/PersonName";
import { resourceIconClassName } from "@/components/projects/ProjectResources";
import { buttonClassName } from "@/components/ui/Button";
import { GroupHeading } from "@/components/ui/GroupHeading";
import { IconNote } from "@/components/ui/IconNote";
import { Pill } from "@/components/ui/Pill";
import { DownloadIcon, WarningIcon } from "@/components/ui/icons";
import { formatDay } from "@/lib/activity/calendar";
import { storageDownloadUrl } from "@/lib/storage/file-url";
import type { ProgramSession, ProgramTalk, ProgramTrack } from "@/lib/studio/load-sessions";
import { presentersWrite } from "@/lib/studio/session-page";
import { programShortLabel, PROGRAMS, type ProgramSlug } from "@/lib/studio/programs";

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
}) {
  const upcoming = session.date > now;
  const lecture = PROGRAMS[slug].lecture;
  // On a card, a talk whose slides its presenter has yet to upload is marked, as
  // a reminder: only until the session's day is over.
  const awaited = !opened && presentersWrite(session) && (session.until ?? session.date) >= now;
  const talksOf = (id: string) => session.talks.filter((talk) => talk.track?.id === id);
  const chosen = session.tracks.find((row) => row.id === track);

  return (
    <>
      {/* Opened: a larger number with its date small beside it, and room below; on a card the date sits on the right. */}
      <div
        className={clsx(
          "flex items-baseline gap-3",
          opened ? "mb-5 flex-wrap gap-y-1 max-sm:mb-3" : "justify-between",
        )}
      >
        <span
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
        </span>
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
          {/* On one line with the day, so it never wraps to a line of its own. */}
          {action ? <span className="-my-2 ml-1 inline-flex align-middle">{action}</span> : null}
        </span>
        {session.note && opened ? (
          <span className="text-small font-medium text-muted">· {session.note}</span>
        ) : null}
      </div>

      {picker}

      {session.talks.length === 0 ? (
        <p className="text-small text-muted">
          {upcoming ? "발표가 확정되지 않았습니다." : "발표 기록이 없습니다."}
        </p>
      ) : !session.tracks.length ? (
        <TalkList
          talks={session.talks}
          lecture={lecture}
          opened={opened}
          awaited={awaited}
          aside={aside}
          manage={manage}
        />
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
            const talks = talksOf(row.id);
            return (
              <div
                key={row.id}
                className={clsx(
                  "grid grid-cols-1 content-start gap-3",
                  !talks.length && "max-lg:hidden",
                )}
              >
                {talks.length ? <TrackLabel track={row} /> : null}
                <TalkList talks={talks} lecture={lecture} awaited={awaited} aside={aside} />
              </div>
            );
          })}
        </div>
      ) : chosen ? (
        // Opened at one track: its talks alone, as a Seminar lists its talks.
        talksOf(chosen.id).length ? (
          <TalkList
            talks={talksOf(chosen.id)}
            lecture={lecture}
            opened
            aside={aside}
            manage={manage}
          />
        ) : (
          <p className="text-small text-muted">이 회차에는 {chosen.label} 발표가 없습니다.</p>
        )
      ) : (
        // Opened at every track: each track's talks under the heading every list
        // on the site uses for its groups (name, count, rule), one track after another.
        <div className="grid grid-cols-1 gap-14 max-sm:gap-10">
          {session.tracks
            .filter((row) => talksOf(row.id).length)
            .map((row) => (
              <section key={row.id} aria-label={row.name} className="grid grid-cols-1 gap-6">
                <GroupHeading
                  title={<span title={row.name}>{row.label}</span>}
                  count={`${talksOf(row.id).length}개 발표`}
                />
                <TalkList
                  talks={talksOf(row.id)}
                  lecture={lecture}
                  opened
                  aside={aside}
                  manage={manage}
                />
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

/**
 * Talks one under another: a lecture's topic then its lecturer, or a talk's
 * speaker then its title. Opened, there is more room between talks and a line
 * between them; on a card they sit close.
 */
function TalkList({
  talks,
  lecture = false,
  opened = false,
  awaited = false,
  aside,
  manage,
}: {
  talks: ProgramTalk[];
  lecture?: boolean;
  opened?: boolean;
  /** Slides are expected of every talk, so one without them is marked. */
  awaited?: boolean;
  aside?: (talk: ProgramTalk) => ReactNode;
  manage?: (talk: ProgramTalk) => ReactNode;
}) {
  return (
    <ul className={clsx("grid grid-cols-1", opened ? "divide-y divide-soft-line" : "gap-3.5")}>
      {talks.map((talk) => (
        <li
          key={talk.id}
          className={clsx(
            opened && "py-6 first:pt-0 last:pb-0",
            // The member's own talk on the diagonal tint of the site's cards, in the program's colour and
            // deepest at the bottom right, reaching a little past the text on every side so that the text
            // keeps its line with the other talks.
            opened &&
              talk.mine &&
              "relative isolate before:absolute before:-inset-x-5 before:inset-y-2 before:-z-10 before:rounded-card before:border before:border-green-800/15 before:bg-linear-to-tl before:from-green-100 before:to-surface before:to-70% first:before:-top-4 last:before:-bottom-4 max-sm:before:-inset-x-2.5",
          )}
        >
          <TalkItem
            talk={talk}
            lecture={lecture}
            opened={opened}
            missing={awaited && !talk.files.length}
            aside={aside?.(talk)}
            manage={manage?.(talk)}
          />
        </li>
      ))}
    </ul>
  );
}

/** One talk: who gave it and its title (a lecture: its topic, then who gave it), its keywords, its slides on the right. */
function TalkItem({
  talk,
  lecture = false,
  opened = false,
  missing = false,
  aside,
  manage,
}: {
  talk: ProgramTalk;
  lecture?: boolean;
  opened?: boolean;
  /** Its presenter has yet to upload the slides. */
  missing?: boolean;
  /** Shown on the right instead of the slides. */
  aside?: ReactNode;
  /** Shown at the very right, beside the slides or `aside`. */
  manage?: ReactNode;
}) {
  const speakers = !talk.speakers.length ? null : opened ? (
    // Opened, each name has the member's tags beside it: title, grade, generation.
    <span className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
      {talk.speakers.map((speaker) => (
        <span key={speaker.name} className="inline-flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <PersonName person={speaker} />
          {speaker.member ? (
            <>
              <MemberSigns member={speaker.member} />
              <MemberTags
                position={speaker.member.position}
                grade={speaker.member.grade}
                generation={speaker.member.generation}
              />
            </>
          ) : null}
        </span>
      ))}
    </span>
  ) : (
    <>
      {talk.speakers.map((speaker, i) => (
        // Above a card's click layer, so a name can be hovered and followed.
        <span key={speaker.name} className="relative z-10">
          {i > 0 ? ", " : ""}
          <PersonName person={speaker} />
        </span>
      ))}
      {missing ? (
        // Above a card's click layer.
        <IconNote
          text="발표자료가 업로드되지 않았습니다."
          className="relative z-10 -my-1.5 align-[-0.15em]"
        >
          <WarningIcon className="size-[1.05em] fill-amber-100 text-amber-800" />
        </IconNote>
      ) : null}
    </>
  );
  const title = talk.title || <span className="text-muted">제목 없음</span>;
  return (
    <div className="flex items-start gap-3">
      <div className={clsx("grid min-w-0 flex-1 grid-cols-1", opened ? "gap-1.5" : "gap-1")}>
        {lecture ? (
          // A lecture: its topic, then who gave it.
          <>
            <p
              className={clsx(
                "leading-snug font-semibold text-ink",
                opened ? "text-heading" : "text-subheading",
              )}
            >
              {title}
            </p>
            {speakers ? (
              <p
                className={clsx(
                  "text-muted",
                  opened ? "flex items-center gap-2" : "text-[0.9375rem] leading-snug",
                )}
              >
                <span className="shrink-0">{"강의자 · "}</span>
                {speakers}
              </p>
            ) : null}
          </>
        ) : (
          // A talk: who gave it, in bold, then its title.
          <>
            {speakers ? (
              <p
                className={clsx(
                  "font-bold",
                  talk.mine ? "text-green-700" : "text-ink",
                  opened ? "text-[1.125rem] leading-snug" : "text-[1.0625rem]",
                )}
              >
                {speakers}
              </p>
            ) : null}
            <p
              className={clsx(
                "leading-snug text-body",
                // On a card a size over the site's small text, so a title reads easily.
                opened ? "text-[1rem]" : "text-[0.9375rem]",
              )}
            >
              {title}
            </p>
          </>
        )}
        {talk.keywords.length ? (
          <div className={clsx("flex flex-wrap gap-1.5", opened ? "mt-1.5" : "mt-1")}>
            {talk.keywords.map((keyword) => (
              <Pill key={keyword} title={keyword}>
                {keyword}
              </Pill>
            ))}
          </div>
        ) : null}
      </div>
      {aside ? (
        <div className="relative z-10 shrink-0">{aside}</div>
      ) : talk.files.length ? (
        // Its slides, saved under their own names (shown on hover): on a card
        // round download icons in the corner, as on a project card; opened,
        // buttons that say so, like the presenter's own 업로드 and 수정.
        <div
          className={clsx(
            "relative z-10 flex shrink-0 gap-1.5",
            opened && "flex-col items-end max-sm:gap-1",
          )}
          role="group"
          aria-label="발표자료"
        >
          {talk.files.map((file, i) => {
            const label = talk.files.length > 1 ? `PDF 다운로드 ${i + 1}` : "PDF 다운로드";
            return (
              <a
                key={file.path}
                href={storageDownloadUrl(file.path, file.name)}
                title={file.name}
                aria-label={opened ? undefined : label}
                className={
                  opened
                    ? clsx(buttonClassName({ variant: "secondary", size: "sm" }), "gap-1.5")
                    : resourceIconClassName
                }
              >
                <DownloadIcon className="size-4" />
                {opened ? label : null}
              </a>
            );
          })}
        </div>
      ) : null}
      {manage ? <div className="relative z-10 -ml-1 shrink-0">{manage}</div> : null}
    </div>
  );
}
