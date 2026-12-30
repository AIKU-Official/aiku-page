"use client";

import { useState } from "react";

import { FieldPair } from "@/components/edit/EditFields";
import { EditorPeek, type EditOutcome } from "@/components/edit/EditorPeek";
import { PeopleInput } from "@/components/edit/PeopleInput";
import { type Officers, orgChanges, orgForm, readOfficers } from "@/lib/members/org-chart";
import { DEPARTMENT_HEADS, membersOf, type PositionTitle } from "@/lib/members/positions";
import { runOp } from "@/lib/ops/client";

/** The whole chart of the generation in office: who holds each position (positions.*). */
export function OrgChartEditor({
  officers,
  me,
  onSaved,
  onClose,
}: {
  officers: Officers;
  /** Who is signed in. */
  me: string;
  onSaved: () => void;
  onClose: () => void;
}) {
  const { generation } = officers;
  const [before, setBefore] = useState(() => orgForm(officers));
  const [form, setForm] = useState(before);

  const save = async (): Promise<EditOutcome> => {
    for (const { name, args } of orgChanges(before, form, generation, me)) {
      const result = await runOp(name, args);
      if (!result.ok) {
        // Some may have gone through: the next try starts from what is kept now.
        const now = await runOp("positions.list", { generation });
        if (now.ok) setBefore(orgForm(readOfficers(now.data)));
        onSaved();
        return result.message;
      }
    }
    onSaved();
    return null;
  };

  const people = (title: PositionTitle) => (
    <PeopleInput
      key={title}
      label={title}
      value={form[title]}
      onChange={(value) => setForm((now) => ({ ...now, [title]: value }))}
    />
  );

  return (
    <EditorPeek title={`${generation}기 조직도 수정`} onSave={save} onClose={onClose}>
      <FieldPair>
        {people("회장")}
        {people("부회장")}
      </FieldPair>
      {DEPARTMENT_HEADS.map((head) => (
        <FieldPair key={head}>
          {people(head)}
          {people(membersOf(head))}
        </FieldPair>
      ))}
      <p className="text-small text-muted">
        회장과 부회장에게는 회장단 권한, 기술학술부장에게는 기학부장 권한이 이 기수의 재임 기간 동안
        함께 배정되며, 직책이 해제되면 함께 해제됩니다. 배정된 권한은 권한 탭에서 변경할 수
        있습니다.
      </p>
    </EditorPeek>
  );
}
