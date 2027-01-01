"use client";

import clsx from "clsx";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { ManageButton } from "@/components/edit/ManageButton";
import { heldBy, type Officers } from "@/lib/members/org-chart";
import { membersOf } from "@/lib/members/positions";
import { useCan } from "@/lib/ops/client";

import { OrgTree } from "./OrgTree";

const OrgChartEditor = dynamic(() =>
  import("./OrgChartEditor").then((module) => module.OrgChartEditor),
);

type Member = { id: string; name: string };

/**
 * The organisation chart of the generation in office: who holds each position, and the
 * members of each department. The one pencil edits the whole chart. The next generation's
 * officers are on the 기수 전환 tab.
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
  const { generation } = officers;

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

      <OrgTree
        className="mt-5"
        seats={(title) => heldBy(officers, title).length}
        people={(title, seat) => <People members={heldBy(officers, title).slice(seat, seat + 1)} />}
        members={(title) => {
          const members = heldBy(officers, membersOf(title));
          return members.length ? <People members={members} below /> : null;
        }}
      />

      {editing ? (
        <OrgChartEditor
          officers={officers}
          me={me}
          onSaved={router.refresh}
          onClose={() => setEditing(false)}
        />
      ) : null}
    </section>
  );
}

function People({
  members,
  below = false,
}: {
  members: Member[];
  /** The members of a department, under its lead. */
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
        <span
          key={member.id}
          className={clsx("px-1", below ? "text-small text-body" : "font-semibold text-ink")}
        >
          {member.name}
        </span>
      ))}
    </span>
  );
}
