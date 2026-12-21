"use client";

import clsx from "clsx";
import type { CSSProperties, ReactNode } from "react";

import { MemberTags } from "@/components/members/MemberTags";
import { PersonName } from "@/components/projects/PersonName";
import { resourceIconClassName } from "@/components/projects/ProjectResources";
import { buttonClassName } from "@/components/ui/Button";
import { Pill } from "@/components/ui/Pill";
import { DownloadIcon } from "@/components/ui/icons";
import { formatDay } from "@/lib/activity/calendar";
import { storageDownloadUrl } from "@/lib/storage/public-url";
import type { ProgramSession, ProgramTalk, ProgramTrack } from "@/lib/studio/load-sessions";
import { PROGRAMS, type ProgramSlug } from "@/lib/studio/programs";

/**
 * What a session shows at a glance: its number and date, then its talks. A
 * lecture (PROGRAMS.lecture: DeepIntoDeep) shows its topic and lecturer; talks
 * show who gave them, then their title. A session whose run has tracks
 * (Momentum) puts each track in its own column on a card, in the run's order,
 * so it grows sideways rather than down. The card and the session's own page
 * both render this; with `onOpen` the number is a button whose click layer
 * covers the whole card. `opened` is the session's own page, where there is
 * room to read: its number, names and titles are larger there, with each
 * presenter's tags, and the talks of a run with tracks are those of `track`,
 * or all of them under a heading per track; `picker` goes between the number
 * and the talks (the choice of track).
 * `aside` may put something on the right of a talk in place of its slides
 * (the presenter's own button to fill it in).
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
}) {
  const upcoming = session.date > now;
  const lecture = PROGRAMS[slug].lecture;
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
          ) : (
            session.title
          )}
          {session.note && !opened ? (
            <span className="ml-2 text-small font-medium text-muted">{session.note}</span>
          ) : null}
        </span>
        <span
          className={clsx(
            "text-small tabular-nums",
            upcoming || opened ? "text-muted" : "text-body",
          )}
        >
          {formatDay(session.date)}
          {session.date === now ? (
            <Pill tone="bg-ink text-surface" className="ml-2">
              오늘
            </Pill>
          ) : null}
        </span>
        {session.note && opened ? (
          <span className="text-small font-medium text-muted">· {session.note}</span>
        ) : null}
      </div>

      {picker}

      {session.talks.length === 0 ? (
        <p className="text-small text-muted">
          {upcoming ? "아직 발표가 정해지지 않았습니다." : "발표 기록이 없습니다."}
        </p>
      ) : !session.tracks.length ? (
        <TalkList talks={session.talks} lecture={lecture} opened={opened} aside={aside} />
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
                <TalkList talks={talks} lecture={lecture} aside={aside} />
              </div>
            );
          })}
        </div>
      ) : chosen ? (
        // Opened at one track: its talks alone, as a Seminar lists its talks.
        talksOf(chosen.id).length ? (
          <TalkList talks={talksOf(chosen.id)} lecture={lecture} opened aside={aside} />
        ) : (
          <p className="text-small text-muted">이 회차에는 {chosen.label} 발표가 없습니다.</p>
        )
      ) : (
        // Opened at every track: each track's talks under its name, one track after another.
        <div className="grid grid-cols-1 divide-y divide-line">
          {session.tracks
            .filter((row) => talksOf(row.id).length)
            .map((row) => (
              <section
                key={row.id}
                aria-label={row.name}
                className="grid grid-cols-1 gap-5 py-8 first:pt-0 last:pb-0 max-sm:py-6"
              >
                <TrackHeading track={row} count={talksOf(row.id).length} />
                <TalkList talks={talksOf(row.id)} lecture={lecture} opened aside={aside} />
              </section>
            ))}
        </div>
      )}
    </>
  );
}

/**
 * The head of a track's talks on the session page: a band in the program's
 * colour with a bar, the track's name large and how many talks it has, so it
 * reads as a section and not as one more pill beside a presenter's name.
 */
function TrackHeading({ track, count }: { track: ProgramTrack; count: number }) {
  return (
    <h3 className="flex items-center gap-3 rounded-control border border-green-200/70 bg-green-50 px-4 py-3 max-sm:px-3.5 max-sm:py-2.5">
      <span aria-hidden="true" className="h-5 w-1 shrink-0 rounded-full bg-green-500" />
      <span className="flex min-w-0 flex-1 items-baseline gap-2.5">
        <span className="text-subheading font-bold text-green-800">{track.label}</span>
        {track.name !== track.label ? (
          <span className="truncate text-small text-muted">{track.name}</span>
        ) : null}
      </span>
      <span className="shrink-0 text-small text-muted tabular-nums">발표 {count}</span>
    </h3>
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
  aside,
}: {
  talks: ProgramTalk[];
  lecture?: boolean;
  opened?: boolean;
  aside?: (talk: ProgramTalk) => ReactNode;
}) {
  return (
    <ul className={clsx("grid grid-cols-1", opened ? "divide-y divide-soft-line" : "gap-3.5")}>
      {talks.map((talk) => (
        <li key={talk.id} className={clsx(opened && "py-6 first:pt-0 last:pb-0")}>
          <TalkItem talk={talk} lecture={lecture} opened={opened} aside={aside?.(talk)} />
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
  aside,
}: {
  talk: ProgramTalk;
  lecture?: boolean;
  opened?: boolean;
  /** Shown on the right instead of the slides. */
  aside?: ReactNode;
}) {
  const speakers = !talk.speakers.length ? null : opened ? (
    // Opened, each name has the member's tags beside it: title, grade, generation.
    <span className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
      {talk.speakers.map((speaker) => (
        <span key={speaker.name} className="inline-flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <PersonName person={speaker} />
          {speaker.member ? (
            <MemberTags
              position={speaker.member.position}
              grade={speaker.member.grade}
              generation={speaker.member.generation}
            />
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
    </>
  );
  const title = talk.title || <span className="text-muted">제목 없음</span>;
  return (
    <div className="flex items-start gap-3">
      <div className={clsx("grid min-w-0 flex-1 grid-cols-1", opened ? "gap-2" : "gap-1")}>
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
              <p className={clsx("text-muted", opened ? "flex items-center gap-2" : "text-small")}>
                <span className="shrink-0">{"강의자 · "}</span>
                {speakers}
              </p>
            ) : null}
          </>
        ) : (
          // A talk: who gave it, in bold, then its title.
          <>
            {speakers ? (
              <p className={clsx("font-bold text-ink", opened && "text-[1.375rem] leading-snug")}>
                {speakers}
              </p>
            ) : null}
            <p
              className={clsx(
                "leading-snug text-body",
                opened ? "text-subheading font-normal" : "text-small",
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
    </div>
  );
}
