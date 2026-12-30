"use client";

import { Fragment, useEffect, useRef, useState } from "react";

import { getProjects } from "@/actions/projects";
import { ManageButton } from "@/components/edit/ManageButton";
import { buttonClassName } from "@/components/ui/Button";
import { EmptyNotice } from "@/components/ui/EmptyNotice";
import { GroupHeading } from "@/components/ui/GroupHeading";
import { ChevronDownIcon } from "@/components/ui/icons";
import { Section, SectionHead } from "@/components/ui/Section";
import { useCan } from "@/lib/ops/client";
import { ALL_PROJECTS, emptyFilterText, getProjectSeasonList } from "@/lib/projects/filter";
import { periodsOf } from "@/lib/projects/narrowing";
import type { ProjectArchive as Archive } from "@/lib/projects/repository";
import type { Project } from "@/lib/projects/types";
import { seasonName, seasonOn } from "@/lib/seasons/name";
import { useToday } from "@/lib/time/use-today";

import { preloadProjectBody } from "./ProjectBody";
import { ProjectEditor } from "./ProjectEditor";
import { ProjectEntry } from "./ProjectEntry";
import { ProjectFilters } from "./ProjectFilters";
import { ProjectGate } from "./ProjectGate";
import { TagEditor } from "./TagEditor";
import { useProjectFilter } from "./use-project-filter";
import { useSeasonSteps } from "./use-season-steps";

/** Every project, with its filters, for a signed-in member. */
export function ProjectArchive() {
  return (
    <ProjectGate
      load={getProjects}
      keepAs="projects"
      frame={(inPlace) => (
        <Section>
          <div className="site-container">{inPlace}</div>
        </Section>
      )}
    >
      {(archive, _, reload) => <ProjectList {...archive} reload={reload} />}
    </ProjectGate>
  );
}

function ProjectList({
  seasons: allSeasons,
  projects,
  reload,
}: Archive & { reload: () => Promise<void> }) {
  const can = useCan();
  // What is being edited here: a new project, or the field tags.
  const [editing, setEditing] = useState<"project" | "tags" | null>(null);
  const seasonNames = allSeasons.map((season) => season.name);
  const { year, term } = seasonOn(allSeasons, useToday());
  const thisSeason = seasonName(year, term);
  const seasons = getProjectSeasonList(allSeasons, projects);
  const filter = useProjectFilter(seasons);
  const all = filter.season === ALL_PROJECTS;
  // The full list is long, so it opens two seasons at a time. A chosen season
  // or a prize / tag filter is already short and is listed whole.
  const steps = useSeasonSteps(projects, all && !filter.narrowed);
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(preloadProjectBody, []);

  const add = can("projects:write") ? (
    <ManageButton kind="add" label="프로젝트 추가" onClick={() => setEditing("project")} />
  ) : null;

  const isVisible = (project: Project) => filter.matches(project) && steps.isOpen(project);
  const visible = projects.filter(isVisible);

  const chooseSeason = (season: string) => {
    filter.setSeason(season);
    listRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <>
      {/* White like the first section of every other page; the list below continues it. */}
      <Section className="pb-0 max-lg:pb-0 max-sm:pb-0">
        <div className="site-container">
          <SectionHead eyebrow="Filter" title="프로젝트 조회">
            <p>
              시즌, 수상, 분야 태그로 프로젝트를 조회하고 문제의식, 접근 방식, 발표자료, GitHub
              링크를 확인할 수 있습니다.
            </p>
          </SectionHead>
          {projects.length ? (
            <ProjectFilters
              filter={filter}
              onSeason={chooseSeason}
              seasons={seasons}
              projects={projects}
              editTags={
                can("tags:write") ? (
                  <ManageButton kind="edit" label="태그 수정" onClick={() => setEditing("tags")} />
                ) : null
              }
              add={add}
            />
          ) : null}
        </div>
      </Section>

      <Section className="pt-14 max-lg:pt-10 max-sm:pt-6">
        <div
          ref={listRef}
          className="site-container grid scroll-mt-[calc(var(--header-height)+24px)] gap-5 max-sm:gap-3"
        >
          {projects.map((project, index) => {
            // When every season is listed, each one starts under its own heading.
            const inSeason = visible.filter((other) => other.period === project.period).length;
            const startsSeason =
              all && inSeason > 0 && project.period !== projects[index - 1]?.period;
            return (
              <Fragment key={project.id}>
                {startsSeason ? (
                  <GroupHeading
                    title={project.period}
                    count={`${inSeason}개 프로젝트`}
                    className="not-first:mt-10 max-sm:not-first:mt-7"
                  />
                ) : null}
                <div hidden={!isVisible(project)} className="min-w-0 motion-safe:animate-fade">
                  <ProjectEntry project={project} seasons={seasonNames} onEdited={reload} />
                </div>
              </Fragment>
            );
          })}
          {projects.some(filter.matches) ? null : (
            <EmptyNotice>
              {filter.narrowed
                ? "조건에 맞는 프로젝트가 없습니다."
                : emptyFilterText(filter.season)}
            </EmptyNotice>
          )}
          {/* Without a project there are no filters, and so no line above to hold it. */}
          {projects.length || !add ? null : <div className="justify-self-end">{add}</div>}
          {steps.hidden > 0 ? (
            <div className="mt-4 flex justify-center">
              <button
                type="button"
                onClick={steps.openMore}
                className={buttonClassName({ variant: "secondary", fullWidthOnMobile: false })}
              >
                이전 시즌 더보기
                <ChevronDownIcon className="size-4" />
              </button>
            </div>
          ) : null}
        </div>
      </Section>
      {editing === "project" ? (
        <ProjectEditor
          project={null}
          seasons={seasonNames}
          // The season chosen on the page, else the one it is now.
          season={
            all
              ? (seasonNames.find((name) => name === thisSeason) ?? periodsOf(projects)[0] ?? "")
              : filter.season
          }
          onSaved={reload}
          onClose={() => setEditing(null)}
        />
      ) : editing === "tags" ? (
        <TagEditor onSaved={reload} onClose={() => setEditing(null)} />
      ) : null}
    </>
  );
}
