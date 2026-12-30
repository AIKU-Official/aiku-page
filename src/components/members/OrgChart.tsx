"use client";

import clsx from "clsx";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { type CSSProperties, type ReactNode, useState } from "react";

import { ManageButton } from "@/components/edit/ManageButton";
import { positionCardClassName, positionToneClassName } from "@/components/members/tones";
import { Pill } from "@/components/ui/Pill";
import type { Officers } from "@/lib/members/org-chart";
import {
  DEPARTMENT_HEADS,
  departmentOf,
  membersOf,
  type PositionTitle,
} from "@/lib/members/positions";
import { useCan } from "@/lib/ops/client";

import { TitleIcon } from "./RoleSigns";

const MemberEditor = dynamic(() => import("./MemberEditor").then((module) => module.MemberEditor));
const OrgChartEditor = dynamic(() =>
  import("./OrgChartEditor").then((module) => module.OrgChartEditor),
);

type Member = { id: string; name: string };

/**
 * The society's organisation chart: 회장, 부회장 under them, and the five departments
 * side by side, on phones one under another, each with its head and under them its members. Of the generation in office alone: the
 * next one's officers are named by command (positions.set) and shown on no page. A
 * press on a name opens the member; the one pencil edits the whole chart.
 */
export function OrgChart({
  officers,
  me,
  className,
}: {
  officers: Officers;
  /** Who is signed in. */
  me: string;
  /** Its margins. */
  className?: string;
}) {
  const router = useRouter();
  const can = useCan();
  const [editing, setEditing] = useState(false);
  const [member, setMember] = useState<Member | null>(null);
  const { generation, positions } = officers;
  const held = (title: PositionTitle) =>
    positions.filter((row) => row.title === title).map((row) => row.member);
  const people = (title: PositionTitle) => <People members={held(title)} onOpen={setMember} />;

  return (
    <section aria-labelledby="org-chart" className={className}>
      <div className="flex min-h-10 items-center gap-2">
        <h2 id="org-chart" className="text-heading text-ink">
          {generation}기 조직도
        </h2>
        {can("positions:write") ? (
          <ManageButton
            kind="edit"
            label={`${generation}기 조직도 수정`}
            onClick={() => setEditing(true)}
          />
        ) : null}
      </div>

      <div className="mt-5 grid">
        {(["회장", "부회장"] as const).map((title) => (
          <div
            key={title}
            // The line down to the next level, in the middle; on phones by the rail at the left.
            className="relative justify-self-center pb-6 after:absolute after:bottom-0 after:left-1/2 after:h-6 after:w-px after:bg-line-strong max-sm:justify-self-stretch max-sm:pb-3 max-sm:after:left-5 max-sm:after:h-3"
          >
            <Box tone={positionCardClassName(title)} className="min-w-44 max-sm:w-full">
              <Pill tone={positionToneClassName(title)}>{title}</Pill>
              {people(title)}
            </Box>
          </div>
        ))}
        <ul
          style={{ "--columns": DEPARTMENT_HEADS.length } as CSSProperties}
          className="-mx-1.5 grid grid-cols-[repeat(var(--columns),minmax(0,1fr))] max-lg:-mx-1 max-sm:mx-0 max-sm:grid-cols-1"
        >
          {DEPARTMENT_HEADS.map((title) => (
            <li
              key={title}
              // `before` is the line along all of them (on phones down them), `after` the one to this box.
              className={clsx(
                "relative px-1.5 pt-6 before:absolute before:inset-x-0 before:top-0 before:h-px before:bg-line-strong first:before:left-1/2 last:before:right-1/2 max-lg:px-1",
                "after:absolute after:top-0 after:left-1/2 after:h-6 after:w-px after:bg-line-strong",
                "max-sm:pt-0 max-sm:pr-0 max-sm:pb-2 max-sm:pl-10 max-sm:before:inset-x-auto max-sm:before:inset-y-0 max-sm:before:left-5 max-sm:before:h-auto max-sm:before:w-px max-sm:first:before:left-5 max-sm:last:before:right-auto max-sm:last:before:bottom-[calc(50%+0.25rem)]",
                "max-sm:after:top-[calc(50%-0.25rem)] max-sm:after:left-5 max-sm:after:h-px max-sm:after:w-5",
              )}
            >
              <Box className="h-full">
                <span className="flex items-center gap-1.5 text-small font-medium whitespace-nowrap text-body">
                  <TitleIcon title={title} className="max-lg:hidden max-sm:block" />
                  {departmentOf(title)}
                </span>
                {people(title)}
                {held(membersOf(title)).length ? (
                  <People members={held(membersOf(title))} onOpen={setMember} below />
                ) : null}
              </Box>
            </li>
          ))}
        </ul>
      </div>

      {editing ? (
        <OrgChartEditor
          officers={officers}
          me={me}
          onSaved={router.refresh}
          onClose={() => setEditing(false)}
        />
      ) : null}
      {member ? (
        <MemberEditor
          id={member.id}
          name={member.name}
          onSaved={router.refresh}
          onRemoved={router.refresh}
          onClose={() => setMember(null)}
        />
      ) : null}
    </section>
  );
}

const Box = ({
  tone,
  className,
  children,
}: {
  /** The border and wash of an officer's card, as on Members. */
  tone?: string | null;
  className?: string;
  children: ReactNode;
}) => (
  <div
    className={clsx(
      "grid content-start justify-items-center gap-2 rounded-card border bg-surface px-3 py-3.5 max-sm:flex max-sm:min-h-12 max-sm:flex-wrap max-sm:items-center max-sm:justify-between max-sm:px-4 max-sm:py-2",
      tone ?? "border-line",
      className,
    )}
  >
    {children}
  </div>
);

function People({
  members,
  onOpen,
  below = false,
}: {
  members: Member[];
  onOpen: (member: Member) => void;
  /** The members of a department, under its head. */
  below?: boolean;
}) {
  if (!members.length) return <span className="text-muted">미정</span>;
  return (
    <span
      className={clsx(
        "flex flex-wrap justify-center gap-x-2 max-sm:justify-end",
        below && "w-full gap-x-1 border-t border-soft-line pt-2",
      )}
    >
      {members.map((member) => (
        <button
          key={member.id}
          type="button"
          aria-label={`${member.name} 수정`}
          onClick={() => onOpen(member)}
          className={clsx(
            "cursor-pointer rounded-control px-1 underline-offset-4 hover:underline",
            below ? "text-small text-body" : "font-semibold text-ink",
          )}
        >
          {member.name}
        </button>
      ))}
    </span>
  );
}
