"use client";

import clsx from "clsx";
import { Fragment, useEffect, useRef, useState, useSyncExternalStore } from "react";

import { getProjects } from "@/actions/projects";
import { ManageButton } from "@/components/edit/ManageButton";
import { GroupHeading } from "@/components/ui/GroupHeading";
import { Section, SectionHead } from "@/components/layout/Section";
import { buttonClassName } from "@/components/ui/Button";
import { EmptyNotice } from "@/components/ui/EmptyNotice";
import { ChevronDownIcon } from "@/components/ui/icons";
import {
  ALL_PROJECTS,
  emptyFilterText,
  filterFromHash,
  filterStatusText,
  getProjectSeasonList,
  hashForFilter,
} from "@/lib/projects/filter";
import { RANK_TONES, RANKS, rankLabel } from "@/components/ui/ranks";
import { filterChipClassName } from "@/components/ui/filter-chip";
import { FilterStatus } from "@/components/ui/FilterStatus";
import { useCan } from "@/lib/ops/client";
import type { ProjectArchive as Archive } from "@/lib/projects/load";
import { seasonName, seasonOfDate } from "@/lib/seasons/name";
import { useToday } from "@/lib/studio/use-today";
import type { Project } from "@/lib/types";

import { preloadProjectBody } from "./ProjectBody";
import { ProjectEditor } from "./ProjectEditor";
import { ProjectEntry } from "./ProjectEntry";
import { ProjectGate } from "./ProjectGate";
import { TagEditor } from "./TagEditor";

/** Seasons listed at first in the full view, and added by each "더보기". */
const SEASONS_PER_STEP = 2;

const groupLabelClassName = "mb-2.5 text-label text-muted";

const toggled = <T,>(list: T[], value: T) =>
  list.includes(value) ? list.filter((item) => item !== value) : [...list, value];

const subscribeToHash = (onChange: () => void) => {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
};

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
  const { year, term } = seasonOfDate(useToday());
  const thisSeason = seasonName(year, term);
  const seasons = getProjectSeasonList(allSeasons, projects);
  const hash = useSyncExternalStore(
    subscribeToHash,
    () => window.location.hash,
    () => "",
  );
  // A clicked filter wins until the hash is changed from outside (e.g. a link).
  const [selected, setSelected] = useState<string | null>(null);
  const filter = selected ?? filterFromHash(hash, seasons);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onHashChange = () => setSelected(null);
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  // Prize and tag filters narrow the season further; several of each may be on,
  // and a project matching any selected one is shown.
  const [ranks, setRanks] = useState<number[]>([]);
  const [tags, setTags] = useState<string[]>([]);
  const [tagsOpen, setTagsOpen] = useState(false);
  const narrowed = ranks.length > 0 || tags.length > 0;

  const tagCounts = new Map<string, number>();
  for (const project of projects) {
    for (const tag of project.tags) tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
  }
  const allTags = [...tagCounts.entries()].sort(
    (a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "ko"),
  );

  const matches = (project: Project) =>
    (filter === ALL_PROJECTS || project.period === filter) &&
    (!ranks.length || (project.awardRank !== null && ranks.includes(project.awardRank))) &&
    (!tags.length || project.tags.some((tag) => tags.includes(tag)));
  const matching = projects.filter(matches);

  // The full list is long, so it opens two seasons at a time. A chosen season
  // or a prize / tag filter is already short and is listed whole.
  // Coming back to one project (#project-<id>) opens the list down to it.
  const periods = [...new Set(projects.map((project) => project.period))];
  const [seasonSteps, setSeasonSteps] = useState(() => {
    const at = projects.find((project) => `#project-${project.id}` === window.location.hash);
    return at ? Math.floor(periods.indexOf(at.period) / SEASONS_PER_STEP) + 1 : 1;
  });
  useEffect(() => {
    preloadProjectBody();
    // The browser looked for the hash before the projects were here.
    const { hash } = window.location;
    if (hash.startsWith("#project-"))
      document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: "instant" });
  }, []);
  const paged = filter === ALL_PROJECTS && !narrowed;
  const openPeriods = new Set(periods.slice(0, seasonSteps * SEASONS_PER_STEP));
  const hiddenSeasons = paged ? Math.max(0, periods.length - openPeriods.size) : 0;

  const isVisible = (project: Project) =>
    matches(project) && (!paged || openPeriods.has(project.period));
  const visible = projects.filter(isVisible);
  const visibleCount = matching.length;

  const selectFilter = (next: string) => {
    setSelected(next);
    window.history.replaceState(null, "", hashForFilter(next));
    listRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <>
      {/* White like the first section of every other page; the list below continues it. */}
      <Section className="pb-0 max-lg:pb-0 max-sm:pb-0">
        <div className="site-container">
          <SectionHead eyebrow="Filter" title="프로젝트 살펴보기">
            <p>
              시즌을 고르고, 수상작이나 관심 분야 태그로 좁혀 프로젝트의 문제의식, 접근 방식,
              발표자료, GitHub 링크를 확인해보세요.
            </p>
          </SectionHead>
          {projects.length > 0 ? <p className={groupLabelClassName}>시즌</p> : null}
          {projects.length > 0 ? (
            <div className="flex flex-wrap gap-2" role="group" aria-label="프로젝트 시즌 필터">
              {[ALL_PROJECTS, ...seasons].map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={filter === option}
                  onClick={() => selectFilter(option)}
                  className={filterChipClassName(filter === option)}
                >
                  {option === ALL_PROJECTS ? "전체" : option}
                </button>
              ))}
            </div>
          ) : null}
          {projects.length ? (
            <>
              {/* A hairline and its own label set these apart from the season row. */}
              <p className={clsx(groupLabelClassName, "mt-5 border-t border-soft-line pt-5")}>
                수상 · 태그
              </p>
              <div className="flex flex-wrap gap-2" role="group" aria-label="수상·태그 필터">
                {RANKS.map((rank) => (
                  <button
                    key={rank}
                    type="button"
                    aria-pressed={ranks.includes(rank)}
                    onClick={() => setRanks((current) => toggled(current, rank))}
                    className={clsx(
                      "inline-flex h-10 items-center justify-center rounded-full border px-4 text-small font-semibold transition-[border-color,background-color,scale] active:scale-[0.97]",
                      RANK_TONES[rank].chip[ranks.includes(rank) ? "on" : "off"],
                    )}
                  >
                    {rankLabel(rank)}
                  </button>
                ))}
                <button
                  type="button"
                  aria-expanded={tagsOpen}
                  aria-controls="project-tag-list"
                  onClick={() => setTagsOpen((value) => !value)}
                  className={filterChipClassName(tags.length > 0)}
                >
                  태그{tags.length ? ` ${tags.length}` : ""}
                  <ChevronDownIcon
                    className={clsx("size-4 transition-transform", tagsOpen && "rotate-180")}
                  />
                </button>
              </div>
              <div
                id="project-tag-list"
                hidden={!tagsOpen}
                className="mt-2.5 flex flex-wrap gap-1.5 rounded-card border border-soft-line bg-surface-soft p-4 motion-safe:animate-fade max-sm:p-3"
                role="group"
                aria-label="태그 필터"
              >
                {allTags.map(([tag, count]) => (
                  <button
                    key={tag}
                    type="button"
                    aria-pressed={tags.includes(tag)}
                    onClick={() => setTags((current) => toggled(current, tag))}
                    className={clsx(
                      "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-label transition-[border-color,background-color,color]",
                      tags.includes(tag)
                        ? "border-ink bg-ink text-surface"
                        : "border-line bg-surface text-body hover:border-line-strong hover:text-ink",
                    )}
                  >
                    {tag}
                    <span className={tags.includes(tag) ? "text-surface/70" : "text-muted"}>
                      {count}
                    </span>
                  </button>
                ))}
                {can("tags:write") ? (
                  <ManageButton kind="edit" label="태그 수정" onClick={() => setEditing("tags")} />
                ) : null}
              </div>
              <FilterStatus
                active={narrowed}
                action={
                  can("projects:write") ? (
                    <ManageButton
                      kind="add"
                      label="프로젝트 추가"
                      onClick={() => setEditing("project")}
                    />
                  ) : null
                }
                resetLabel="조건 초기화"
                onReset={() => {
                  setRanks([]);
                  setTags([]);
                }}
              >
                {filterStatusText(filter, visibleCount, projects.length, narrowed)}
              </FilterStatus>
            </>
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
              filter === ALL_PROJECTS &&
              inSeason > 0 &&
              project.period !== projects[index - 1]?.period;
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
          {visibleCount === 0 ? (
            <EmptyNotice>
              {narrowed ? "조건에 맞는 프로젝트가 없습니다." : emptyFilterText(filter)}
            </EmptyNotice>
          ) : null}
          {hiddenSeasons > 0 ? (
            <div className="mt-4 flex justify-center">
              <button
                type="button"
                onClick={() => setSeasonSteps((steps) => steps + 1)}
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
            filter !== ALL_PROJECTS
              ? filter
              : (seasonNames.find((name) => name === thisSeason) ?? periods[0] ?? "")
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
