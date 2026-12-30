"use client";

import clsx from "clsx";

import { CenterPeek } from "@/components/ui/CenterPeek";
import { openableCardClassName } from "@/components/ui/openable-card";
import { useCardPeek } from "@/components/ui/use-card-peek";
import { sessionName } from "@/lib/studio/program-page";
import { PROGRAMS, type ProgramSlug, sessionHref } from "@/lib/studio/programs";
import { sessionAnchor } from "@/lib/studio/timeline";
import type { ProgramSession } from "@/lib/studio/types";

import { OpenedSession } from "./OpenedSession";
import { SessionFace } from "./SessionFace";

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
export function SessionCard({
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
          opens && openableCardClassName,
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
          label={sessionName(slug, session)}
          onClose={close}
          origin={origin}
          expandHref={href ?? undefined}
          expandable={sessionPage}
          width={sessionPage ? "max-w-[1240px]" : "max-w-[720px]"}
          // At the end of <body> the panel is outside the page's accent scope, so it takes its own.
          className={clsx(
            PROGRAMS[slug].tone.scope,
            "relative border border-line p-10 max-lg:p-8 max-sm:p-5 max-sm:pt-14",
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
