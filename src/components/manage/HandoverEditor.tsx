"use client";

import { useState } from "react";

import { EditorPeek } from "@/components/edit/EditorPeek";
import { PeopleInput } from "@/components/edit/PeopleInput";
import { useRosterOperations } from "@/components/edit/use-roster-operations";
import type { OrgBox } from "@/components/members/OrgTree";
import { accessLabel } from "@/lib/access/rights";
import { accessOfTitle } from "@/lib/members/access";
import { orgChanges, orgForm } from "@/lib/manage/org-edits";
import { heldBy, type Officers } from "@/lib/members/org-chart";
import {
  departmentOf,
  isDepartmentLead,
  membersOf,
  type PositionTitle,
} from "@/lib/members/positions";
import { formatDay } from "@/lib/time/days";

/** Names who takes over one position, and for a department its members too (positions.*). */
export function HandoverEditor({
  title,
  office,
  next,
  me,
  onSaved,
  onClose,
}: {
  title: OrgBox;
  office: Officers;
  next: Officers;
  /** Who is signed in. */
  me: string;
  onSaved: () => void;
  onClose: () => void;
}) {
  const [before] = useState(() => orgForm(next));
  const [form, setForm] = useState(before);
  const { save } = useRosterOperations(onSaved);
  const holders = heldBy(office, title).map(({ name }) => name);

  const people = (position: PositionTitle) => (
    <PeopleInput
      label={`${next.generation}기 ${position}`}
      value={form[position]}
      onChange={(value) => setForm((now) => ({ ...now, [position]: value }))}
    />
  );

  return (
    <EditorPeek
      title={`${next.generation}기 ${isDepartmentLead(title) ? departmentOf(title) : title} 지정`}
      about={`현재 ${office.generation}기 ${title}: ${holders.join(", ") || "미정"}`}
      onSave={() => save(orgChanges(before, form, next.generation, me))}
      onClose={onClose}
    >
      {people(title)}
      {isDepartmentLead(title) ? people(membersOf(title)) : null}
      <p className="text-small text-muted">{rightsOf(title, office, next)}</p>
    </EditorPeek>
  );
}

/** What naming somebody does to the rights, and when. */
function rightsOf(title: OrgBox, office: Officers, next: Officers): string {
  const access = accessOfTitle(title);
  if (!access) return "이 직책에는 권한이 함께 배정되지 않습니다.";
  const from = next.sharedRightsDay
    ? `${accessLabel(access)}이 함께 배정되어 ${formatDay(next.sharedRightsDay)}부터 적용됩니다.`
    : `${accessLabel(access)}이 함께 배정됩니다.`;
  return next.handoverDay
    ? `${from} ${office.generation}기의 권한은 ${formatDay(next.handoverDay)}에 해제됩니다.`
    : from;
}
