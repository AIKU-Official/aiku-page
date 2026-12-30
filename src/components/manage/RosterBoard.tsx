"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { MemberEditor } from "@/components/members/MemberEditor";
import { OrgChart } from "@/components/members/OrgChart";
import { RoleSigns, roleSignTexts } from "@/components/members/RoleSigns";
import { gradeToneClassName, positionToneClassName } from "@/components/members/tones";
import { EmptyNotice } from "@/components/ui/EmptyNotice";
import { filterChipClassName } from "@/components/ui/filter-chip";
import { FilterStatus } from "@/components/ui/FilterStatus";
import { GroupHeading } from "@/components/ui/GroupHeading";
import { Pill } from "@/components/ui/Pill";
import { SearchInput } from "@/components/ui/SearchInput";
import type { RosterEntry, Signup } from "@/lib/manage/load";
import { matchesQuery } from "@/lib/members/directory";
import type { Officers } from "@/lib/members/org-chart";
import { SHOWN_POSITION_TITLES } from "@/lib/members/positions";
import {
  type GivenAccess,
  ROSTER_GRADES,
  ROSTER_GRADE_LABELS,
  type RosterGrade,
} from "@/lib/members/roster-edits";

import { ManageHead } from "./ManageHead";
import { ManageRoster } from "./ManageRoster";
import { SignupRequests } from "./SignupRequests";

const toneOf = (grade: RosterGrade) => gradeToneClassName[grade === "active_ob" ? "ob" : grade];

/**
 * The roster by generation, the newest first; a press on a name opens the member's
 * editor, where the grade, the position and the rights are changed too. Above it the
 * organisation chart, and the sign-up requests that wait.
 */
export function RosterBoard({
  generations,
  members,
  me,
  officers,
  signups,
  access,
}: {
  /** Their numbers, newest first. */
  generations: number[];
  members: RosterEntry[];
  /** Who is signed in. */
  me: string;
  /** Of the generation in office. */
  officers: Officers;
  signups: Signup[];
  /** The rights given apart from a position, by member. */
  access: Record<string, GivenAccess>;
}) {
  const router = useRouter();
  const [grade, setGrade] = useState<RosterGrade | null>(null);
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const titlesOf = (id: string) =>
    officers.positions.filter((row) => row.member.id === id).map((row) => row.title);

  const shown = members.filter(
    (member) =>
      (!grade || member.grade === grade) &&
      matchesQuery({ ...member, position: titlesOf(member.id).join(" ") }, query),
  );
  const count = (value: RosterGrade | null) =>
    value ? members.filter((member) => member.grade === value).length : members.length;

  return (
    <>
      <ManageHead title="회원" beside={<ManageRoster generations={generations} />} />
      <SignupRequests requests={signups} />

      <OrgChart officers={officers} me={me} className="mb-12 max-sm:mb-9" />

      <div className="grid gap-4">
        <SearchInput
          label="학회원 검색"
          value={query}
          placeholder="이름, 학과, 직책으로 검색 (초성 가능)"
          onChange={setQuery}
        />
        <div className="flex flex-wrap gap-2" role="group" aria-label="등급 필터">
          {[null, ...ROSTER_GRADES].map((value) => (
            <button
              key={value ?? "all"}
              type="button"
              aria-pressed={grade === value}
              onClick={() => setGrade(value)}
              className={`${filterChipClassName(grade === value)} cursor-pointer`}
            >
              {value ? ROSTER_GRADE_LABELS[value] : "전체"}
              <span className="font-medium text-muted tabular-nums">{count(value)}</span>
            </button>
          ))}
        </div>
      </div>
      <FilterStatus
        active={grade !== null || query.trim() !== ""}
        onReset={() => {
          setGrade(null);
          setQuery("");
        }}
      >
        {shown.length}명
      </FilterStatus>

      <div className="mt-10 grid gap-12 max-sm:mt-8 max-sm:gap-9">
        {generations.map((number) => {
          const people = shown.filter((member) => member.generation === number);
          if (!people.length) return null;
          return (
            <section key={number} aria-label={`${number}기`} className="grid gap-4 max-sm:gap-3">
              <GroupHeading
                title={`${number}기`}
                count={`${people.length}명`}
                action={<ManageRoster generations={generations} generation={number} />}
              />
              <ul className="grid grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-2.5 max-sm:grid-cols-2 max-sm:gap-2">
                {people.map((member) => {
                  const titles = titlesOf(member.id);
                  return (
                    <li key={member.id}>
                      <button
                        type="button"
                        aria-label={[
                          `${member.name} 수정`,
                          ...roleSignTexts(titles, access[member.id]),
                        ].join(", ")}
                        onClick={() => setEditing(member)}
                        className="flex h-full w-full cursor-pointer items-center justify-between gap-2 rounded-card border border-line bg-surface px-3 py-2.5 text-left transition-colors hover:border-line-strong"
                      >
                        <span className="min-w-0">
                          <span className="flex items-center gap-1">
                            <span className="truncate font-semibold text-ink">{member.name}</span>
                            <RoleSigns titles={titles} access={access[member.id]} />
                          </span>
                          <span className="block truncate text-label text-muted">
                            {member.department || "학과 미상"}
                          </span>
                        </span>
                        <span className="flex shrink-0 gap-1 max-sm:flex-col max-sm:items-end">
                          {titles
                            .filter((title) => SHOWN_POSITION_TITLES.includes(title))
                            .map((title) => (
                              <Pill key={title} tone={positionToneClassName(title)}>
                                {title}
                              </Pill>
                            ))}
                          <Pill tone={toneOf(member.grade)}>
                            {ROSTER_GRADE_LABELS[member.grade]}
                          </Pill>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
        {shown.length ? null : <EmptyNotice>조건에 맞는 학회원이 없습니다.</EmptyNotice>}
      </div>

      {editing ? (
        <MemberEditor
          id={editing.id}
          name={editing.name}
          onSaved={router.refresh}
          onRemoved={router.refresh}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </>
  );
}
