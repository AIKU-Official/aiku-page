"use client";

import clsx from "clsx";
import { type ReactNode, useState } from "react";

import { chipShapeClassName, filterChipClassName } from "@/components/ui/filter-chip";
import { FilterChips } from "@/components/ui/FilterChips";
import { FilterStatus } from "@/components/ui/FilterStatus";
import { ChevronDownIcon } from "@/components/ui/icons";
import { RANK_TONES, rankLabel, RANKS } from "@/components/ui/ranks";
import { ALL_PROJECTS, filterStatusText } from "@/lib/projects/filter";
import { countTags } from "@/lib/projects/narrowing";
import type { Project } from "@/lib/projects/types";

import type { ProjectFilter } from "./use-project-filter";

const groupLabelClassName = "mb-2.5 text-label text-muted";

/** The archive's choices: a season, prizes, and the field tags in a list that opens; then what is shown. */
export function ProjectFilters({
  filter,
  onSeason,
  seasons,
  projects,
  editTags,
  add,
}: {
  filter: ProjectFilter;
  onSeason: (season: string) => void;
  /** Those with projects, newest first. */
  seasons: string[];
  projects: Project[];
  /** For those who may write: the pencil after the tags, and the "+" of the list. */
  editTags: ReactNode;
  add: ReactNode;
}) {
  const { season, ranks, tags, narrowed } = filter;
  const [tagsOpen, setTagsOpen] = useState(false);

  return (
    <>
      <p className={groupLabelClassName}>시즌</p>
      <FilterChips
        label="프로젝트 시즌 필터"
        options={[ALL_PROJECTS, ...seasons].map((value) => ({
          value,
          text: value === ALL_PROJECTS ? "전체" : value,
        }))}
        isOn={(value) => value === season}
        onPress={onSeason}
      />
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
            onClick={() => filter.toggleRank(rank)}
            className={clsx(
              chipShapeClassName(),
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
        {countTags(projects).map(([tag, count]) => (
          <button
            key={tag}
            type="button"
            aria-pressed={tags.includes(tag)}
            onClick={() => filter.toggleTag(tag)}
            className={filterChipClassName(tags.includes(tag), "sm")}
          >
            {tag}
            <span className="text-muted tabular-nums">{count}</span>
          </button>
        ))}
        {editTags}
      </div>
      <FilterStatus
        active={narrowed || season !== ALL_PROJECTS}
        action={add}
        onReset={filter.reset}
      >
        {filterStatusText(
          season,
          projects.filter(filter.matches).length,
          projects.length,
          narrowed,
        )}
      </FilterStatus>
    </>
  );
}
