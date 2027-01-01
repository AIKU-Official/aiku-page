"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { MemberEditor } from "@/components/members/MemberEditor";
import { RoleSigns, roleSignTexts } from "@/components/people/RoleSigns";
import { gradeToneClassName, positionToneClassName } from "@/components/people/tones";
import { EmptyNotice } from "@/components/ui/EmptyNotice";
import { FilterChips } from "@/components/ui/FilterChips";
import { FilterStatus } from "@/components/ui/FilterStatus";
import { GroupHeading } from "@/components/ui/GroupHeading";
import { ManageHead } from "@/components/ui/ManageHead";
import { Pill } from "@/components/ui/Pill";
import { SearchInput } from "@/components/ui/SearchInput";
import type { AccessLevel } from "@/lib/access/rights";
import type { Signup } from "@/lib/manage/operations";
import { matchesQuery } from "@/lib/members/directory";
import { type HeldPosition, positionLabel, SHOWN_POSITION_TITLES } from "@/lib/members/positions";
import { ROSTER_GRADE_LABELS, ROSTER_GRADES, type RosterGrade } from "@/lib/members/grades";
import type { RosterEntry } from "@/lib/members/types";

import { ManageRoster } from "./ManageRoster";
import { SignupRequests } from "./SignupRequests";

const toneOf = (grade: RosterGrade) => gradeToneClassName[grade === "active_ob" ? "ob" : grade];

/**
 * The roster by generation, the newest first; a press on a name opens the member's
 * editor. Their positions and rights are shown here and changed on the organisation
 * chart (개요) and on 권한. Above it the sign-up requests that wait.
 */
export function RosterBoard({
  generations,
  newest,
  members,
  positions,
  signups,
  access,
}: {
  /** Their numbers, newest first. */
  generations: number[];
  /** The newest whose season has started, by which the grades go. */
  newest: number;
  members: RosterEntry[];
  /** Each member's, of every generation (access.list). */
  positions: Partial<Record<string, HeldPosition[]>>;
  signups: Signup[];
  /** The rights their position does not tell, by member (accessApart). */
  access: Partial<Record<string, AccessLevel>>;
}) {
  const router = useRouter();
  const [grade, setGrade] = useState<RosterGrade | null>(null);
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const positionsOf = (id: string) => positions[id] ?? [];

  const shown = members.filter(
    (member) =>
      (!grade || member.grade === grade) &&
      matchesQuery(
        { ...member, position: positionsOf(member.id).map(positionLabel).join(" ") },
        query,
      ),
  );
  const count = (value: RosterGrade | null) =>
    value ? members.filter((member) => member.grade === value).length : members.length;

  return (
    <>
      <ManageHead
        title="회원"
        beside={<ManageRoster generations={generations} newest={newest} />}
      />
      <SignupRequests requests={signups} />

      <div className="grid gap-4">
        <SearchInput
          label="학회원 검색"
          value={query}
          placeholder="이름, 학과, 직책으로 검색 (초성 가능)"
          onChange={setQuery}
        />
        <FilterChips
          label="등급 필터"
          options={[null, ...ROSTER_GRADES].map((value) => ({
            value,
            text: value ? ROSTER_GRADE_LABELS[value] : "전체",
            count: count(value),
          }))}
          isOn={(value) => grade === value}
          onPress={setGrade}
        />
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
                action={
                  <ManageRoster generations={generations} newest={newest} generation={number} />
                }
              />
              <ul className="grid grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-2.5 max-sm:grid-cols-2 max-sm:gap-2">
                {people.map((member) => {
                  const held = positionsOf(member.id);
                  return (
                    <li key={member.id}>
                      <button
                        type="button"
                        aria-label={[
                          `${member.name} 수정`,
                          ...roleSignTexts(held, access[member.id]),
                        ].join(", ")}
                        onClick={() => setEditing(member)}
                        className="flex h-full w-full cursor-pointer items-center justify-between gap-2 rounded-card border border-line bg-surface px-3 py-2.5 text-left transition-colors hover:border-line-strong"
                      >
                        <span className="min-w-0">
                          <span className="flex items-center gap-1">
                            <span className="truncate font-semibold text-ink">{member.name}</span>
                            <RoleSigns positions={held} access={access[member.id]} />
                          </span>
                          <span className="block truncate text-label text-muted">
                            {member.department || "학과 미상"}
                          </span>
                        </span>
                        <span className="flex shrink-0 flex-col items-end gap-1">
                          {held
                            .filter(({ title }) => SHOWN_POSITION_TITLES.includes(title))
                            .map((position) => (
                              <Pill
                                key={positionLabel(position)}
                                tone={positionToneClassName(position.title)}
                              >
                                {positionLabel(position)}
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
