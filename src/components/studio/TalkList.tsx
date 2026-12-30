import clsx from "clsx";
import type { ReactNode } from "react";

import { MemberTags } from "@/components/people/MemberTags";
import { PersonName, PersonNames } from "@/components/people/PersonName";
import { MemberSigns } from "@/components/people/RoleSigns";
import { buttonClassName } from "@/components/ui/Button";
import { IconNote } from "@/components/ui/IconNote";
import { DownloadIcon, WarningIcon } from "@/components/ui/icons";
import { Pill } from "@/components/ui/Pill";
import { resourceIconClassName } from "@/components/ui/resource-link";
import { storageDownloadUrl } from "@/lib/storage/file-url";
import type { ProgramTalk } from "@/lib/studio/types";

/**
 * Talks one under another: a lecture's topic then its lecturer, or a talk's
 * speaker then its title. Opened, there is more room between talks and a line
 * between them; on a card they sit close.
 */
export function TalkList({
  talks,
  lecture,
  opened,
  awaited,
  aside,
  manage,
}: {
  talks: ProgramTalk[];
  lecture: boolean;
  opened: boolean;
  /** Slides are expected of every talk, so one without them is marked. */
  awaited: boolean;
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
  lecture,
  opened,
  missing,
  aside,
  manage,
}: {
  talk: ProgramTalk;
  lecture: boolean;
  opened: boolean;
  /** Its presenter has yet to upload the slides. */
  missing: boolean;
  /** Shown on the right instead of the slides. */
  aside?: ReactNode;
  /** Shown at the very right, beside the slides or `aside`. */
  manage?: ReactNode;
}) {
  const speakers = !talk.speakers.length ? null : opened ? (
    // Opened, each name has the member's tags beside it: title, grade, generation.
    <span className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
      {talk.speakers.map((speaker, index) => (
        // Two presenters may share a name.
        <span key={index} className="inline-flex flex-wrap items-center gap-x-2.5 gap-y-1">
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
      {/* Above a card's click layer, so a name can be hovered and followed. */}
      <span className="relative z-10">
        <PersonNames people={talk.speakers} />
      </span>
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
