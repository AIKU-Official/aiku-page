"use client";

import clsx from "clsx";
import { useState } from "react";

import { gradeDotClassName, gradeTileClassName } from "@/components/people/tones";
import { EmptyNotice } from "@/components/ui/EmptyNotice";
import { filterChipClassName } from "@/components/ui/filter-chip";
import { FilterStatus } from "@/components/ui/FilterStatus";
import { GroupHeading } from "@/components/ui/GroupHeading";
import { SearchInput } from "@/components/ui/SearchInput";
import { Section, SectionHead } from "@/components/ui/Section";
import { useMemberAccount } from "@/lib/auth/member";
import {
  ALL,
  type DirectoryFilter,
  directoryStatusText,
  generationFromHash,
  hashForGeneration,
  matchesFilter,
} from "@/lib/members/directory";
import {
  type Generation,
  type Member,
  MEMBER_GRADE_LABELS,
  MEMBER_GRADES,
} from "@/lib/members/types";
import { useHashChoice } from "@/lib/ui/use-hash-choice";

import { MemberCard } from "./MemberCard";

export function MemberDirectory({ generations }: { generations: Generation[] }) {
  const generationNames = generations.map((generation) => generation.name);
  const [chosenGeneration, selectGeneration] = useHashChoice(
    (hash) => generationFromHash(hash, generationNames),
    hashForGeneration,
  );
  const [grade, setGrade] = useState<DirectoryFilter["grade"]>(ALL);
  const [query, setQuery] = useState("");
  // A signed-in member's own card leads to their profile page; other cards
  // open the public profile here, when there is one.
  const account = useMemberAccount();
  const ownMemberId = account?.member?.id;
  // Admins (current officers) can open every profile, private ones included.
  const canOpen = (member: Member) => member.hasPublicProfile || Boolean(account?.admin);
  const filter: DirectoryFilter = {
    generation: chosenGeneration,
    grade,
    query,
  };

  const allMembers = generations.flatMap((generation) => generation.members);
  const groups = generations
    .map((generation) => ({
      ...generation,
      members: generation.members.filter((member) =>
        matchesFilter(member, generation.name, filter),
      ),
    }))
    .filter((generation) => generation.members.length > 0);
  const visibleCount = groups.reduce((sum, generation) => sum + generation.members.length, 0);

  const gradeOptions: { value: DirectoryFilter["grade"]; label: string; count: number }[] = [
    { value: ALL, label: "전체", count: allMembers.length },
    ...MEMBER_GRADES.map((value) => ({
      value,
      label: MEMBER_GRADE_LABELS[value],
      count: allMembers.filter((member) => member.grade === value).length,
    })),
  ];

  const isFiltered = filter.generation !== ALL || grade !== ALL || query.trim() !== "";

  return (
    <>
      {/* White like the first section of every other page; the list below continues it. */}
      <Section className="pb-0 max-lg:pb-0 max-sm:pb-0">
        <div className="site-container">
          <SectionHead eyebrow="Directory" title="학회원 조회">
            <p>
              0기부터 현재까지 AIKU와 함께한 학회원입니다. 이름이나 직책으로 검색하고, 등급과 기수로
              조회할 수 있습니다.
            </p>
          </SectionHead>

          {allMembers.length > 0 ? (
            <div className="grid gap-5 max-sm:gap-4">
              <SearchInput
                label="학회원 검색"
                value={query}
                placeholder="이름, 학과, 직책으로 검색 (초성 가능)"
                onChange={setQuery}
              />

              <div
                className="grid grid-cols-4 gap-3 max-sm:grid-cols-2 max-sm:gap-2"
                role="group"
                aria-label="등급 필터"
              >
                {gradeOptions.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={grade === option.value}
                    onClick={() => setGrade(option.value)}
                    className={clsx(
                      "grid gap-1 rounded-card border px-5 py-4 text-left transition-[border-color,background-color,scale] active:scale-[0.98] max-sm:px-4 max-sm:py-3",
                      gradeTileClassName[option.value][
                        grade === option.value ? "selected" : "rest"
                      ],
                    )}
                  >
                    <span className="flex items-center gap-1.5 text-label text-muted">
                      {option.value !== ALL ? (
                        <span
                          aria-hidden="true"
                          className={clsx("size-2 rounded-full", gradeDotClassName[option.value])}
                        />
                      ) : null}
                      {option.label}
                    </span>
                    <span className="text-heading text-ink tabular-nums">
                      {option.count}
                      <span className="ml-0.5 text-small font-medium text-muted">명</span>
                    </span>
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap gap-2" role="group" aria-label="기수 필터">
                {[ALL, ...generationNames].map((option) => (
                  <button
                    key={option}
                    type="button"
                    aria-pressed={filter.generation === option}
                    onClick={() => selectGeneration(option)}
                    className={filterChipClassName(filter.generation === option)}
                  >
                    {option === ALL ? "전체 기수" : option}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          <FilterStatus
            active={isFiltered}
            onReset={() => {
              setQuery("");
              setGrade(ALL);
              selectGeneration(ALL);
            }}
          >
            {directoryStatusText(filter, visibleCount, allMembers.length)}
          </FilterStatus>
        </div>
      </Section>

      <Section className="pt-14 max-lg:pt-10 max-sm:pt-6">
        <div className="site-container grid gap-14 max-lg:gap-10 max-sm:gap-8">
          {groups.map((generation) => (
            <section
              key={generation.id}
              aria-labelledby={`generation-${generation.id}`}
              className="grid gap-5 motion-safe:animate-fade max-sm:gap-3"
            >
              <GroupHeading
                id={`generation-${generation.id}`}
                title={generation.name}
                count={`${generation.members.length}명`}
              />
              <div className="grid grid-cols-4 gap-3 max-lg:grid-cols-3 max-sm:grid-cols-2 max-sm:gap-2">
                {generation.members.map((member) => (
                  <MemberCard
                    key={member.id}
                    member={member}
                    own={member.id === ownMemberId}
                    opens={canOpen(member)}
                  />
                ))}
              </div>
            </section>
          ))}
          {allMembers.length > 0 && visibleCount === 0 ? (
            <EmptyNotice>조건에 맞는 학회원이 없습니다. 검색어나 필터를 변경해 주세요.</EmptyNotice>
          ) : null}
          {allMembers.length === 0 ? <EmptyNotice>공개된 학회원이 없습니다.</EmptyNotice> : null}
        </div>
      </Section>
    </>
  );
}
