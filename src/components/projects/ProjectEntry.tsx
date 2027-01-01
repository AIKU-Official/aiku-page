"use client";

import clsx from "clsx";
import type { ReactNode } from "react";

import { PersonNames } from "@/components/people/PersonName";
import { CenterPeek } from "@/components/ui/CenterPeek";
import { Eyebrow } from "@/components/ui/Eyebrow";
import { FieldTags } from "@/components/ui/FieldTags";
import { openableCardClassName } from "@/components/ui/openable-card";
import { RANK_TONES, RankPill } from "@/components/ui/ranks";
import { useCardPeek } from "@/components/ui/use-card-peek";
import type { NamedPerson } from "@/lib/members/types";
import type { Project } from "@/lib/projects/types";

import { EditProject } from "./EditProject";
import { ProjectBody } from "./ProjectBody";
import { ProjectResources } from "./ProjectResources";

function Heading({
  period,
  awardRank,
  action,
}: Pick<Project, "period" | "awardRank"> & { action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 max-sm:min-h-9">
      <Eyebrow spacing="none">{period || "AIKU"}</Eyebrow>
      {awardRank ? <RankPill rank={awardRank} /> : null}
      {action}
    </div>
  );
}

function People({ people }: { people: NamedPerson[] }) {
  if (!people.length) return null;
  return (
    // Above the card's click layer, so names can be hovered and clicked.
    <dl className="relative z-10 mt-4 grid w-fit gap-1 text-small max-sm:mt-3">
      {(["lead", "member"] as const).map((role) => {
        const group = people.filter((person) => person.role === role);
        return group.length ? (
          <div key={role} className="flex gap-3">
            <dt className="w-9 shrink-0 text-muted">{role === "lead" ? "팀장" : "팀원"}</dt>
            <dd className="min-w-0 text-body">
              <PersonNames people={group} />
            </dd>
          </div>
        ) : null;
      })}
    </dl>
  );
}

const cardPadding = "p-8 max-sm:p-5";

/**
 * What a project shows at a glance. The card and the top of the opened panel
 * both render this, at the same padding, so one can turn into the other.
 */
export function ProjectFace({
  project,
  onOpen,
  action,
  as: Title = "h2",
}: {
  project: Project;
  onOpen?: () => void;
  /** The pencil of an opened project, for those who may edit it. */
  action?: ReactNode;
  /** The title's heading: the page's own on the project's page. */
  as?: "h1" | "h2";
}) {
  const { period, title, tags, oneLine, awardRank, people } = project;
  return (
    <>
      <div className="flex items-start justify-between gap-8 max-lg:flex-col max-lg:gap-5 max-sm:gap-4">
        <div className="min-w-0">
          <Heading period={period} awardRank={awardRank} action={action} />
          <Title className="mt-2 text-[1.625rem] leading-[1.3] font-extrabold tracking-[-0.025em] max-sm:text-[1.25rem]">
            {onOpen ? (
              // The button's ::after covers the card, so the whole card opens the project.
              <button
                type="button"
                onClick={onOpen}
                className="cursor-pointer text-left font-[inherit] tracking-[inherit] after:absolute after:inset-0 after:rounded-card focus-visible:outline-none"
              >
                {title}
              </button>
            ) : (
              title
            )}
          </Title>
          <FieldTags tags={tags} className="mt-4 max-sm:mt-3" />
          <People people={people} />
        </div>
        <div
          className={clsx(
            "relative z-10 shrink-0",
            // On a phone's card the links are icons in the top corner; on the page they sit under the title.
            onOpen && "max-sm:absolute max-sm:top-4 max-sm:right-4",
          )}
        >
          <ProjectResources project={project} />
        </div>
      </div>
      {/* Spans the card, so the sentence wraps as little as possible. */}
      {oneLine ? <p className="mt-4 text-body max-sm:mt-3">{oneLine}</p> : null}
    </>
  );
}

/** A project card. Clicking it unfolds the card into the full write-up. */
export function ProjectEntry({
  project,
  seasons,
  onEdited,
}: {
  project: Project;
  /** The seasons a project may be put in, newest first. */
  seasons: string[];
  /** Reads the list again after the project was edited or deleted. */
  onEdited: () => Promise<void>;
}) {
  const { id, title, awardRank } = project;
  // `size` is the card's when it was opened: the tint in the panel covers exactly that.
  const { card, open, size, origin, openCard, close } = useCardPeek<HTMLElement>();

  return (
    <>
      <article
        ref={card}
        id={`project-${id}`}
        className={clsx(
          "relative reveal scroll-mt-[calc(var(--header-height)+24px)] card",
          openableCardClassName,
          cardPadding,
          awardRank ? RANK_TONES[awardRank].card : "hover:border-line-strong",
          // While open, the panel is this card: the original steps out of view.
          open && "invisible",
        )}
      >
        <ProjectFace project={project} onOpen={openCard} />
      </article>

      {open ? (
        <CenterPeek
          label={title}
          onClose={close}
          origin={origin}
          expandHref={`/projects/${id}`}
          className={clsx("relative isolate border border-line", cardPadding)}
        >
          {/* A prize card's tint: there at the start so the panel matches the card, then faded out. */}
          {awardRank && size ? (
            <div
              data-peek-origin-only
              aria-hidden="true"
              style={size}
              className={clsx(
                "pointer-events-none absolute top-0 left-0 -z-10 rounded-card",
                RANK_TONES[awardRank].card,
              )}
            />
          ) : null}
          <ProjectFace
            project={project}
            action={<EditProject project={project} seasons={seasons} onSaved={onEdited} />}
          />
          {/* Here the write-up uses the panel's full width, and its pictures share one height. */}
          <ProjectBody project={project} />
        </CenterPeek>
      ) : null}
    </>
  );
}
