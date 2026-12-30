"use client";

import { TextField } from "@/components/admin/ui";
import { EditFields, FieldPair } from "@/components/edit/EditFields";
import { EditorPeek, type EditOutcome } from "@/components/edit/EditorPeek";
import { forgetRoster } from "@/components/edit/PeopleInput";
import { changedArgs, NOT_READ, useEditForm } from "@/components/edit/use-edit-form";
import type { ActionResult } from "@/lib/actions/result";
import { removalText, type RemovalPlan } from "@/lib/members/roster-edits";
import { accessLabel } from "@/lib/members/access";
import { runOp } from "@/lib/ops/client";

import { GradeFields } from "./GradeFields";

type Form = {
  name: string;
  generation: string;
  department: string;
  grade: string;
  pinned: boolean;
  /** The newest generation on the roster, by which older ones are OB. */
  newest: number;
};

async function readMember(id: string): Promise<ActionResult<Form>> {
  const [member, positions] = await Promise.all([
    runOp<{
      name: string;
      generation_number: number;
      department: string;
      grade: string;
      grade_pinned: boolean;
    }>("members.get", { member: id }),
    runOp<{ newest_number: number }>("positions.list", {}),
  ]);
  if (!member.ok) return member;
  if (!positions.ok) return positions;
  const { data } = member;
  return {
    ok: true,
    message: "",
    data: {
      name: data.name,
      generation: String(data.generation_number),
      department: data.department,
      grade: data.grade,
      pinned: data.grade_pinned,
      newest: positions.data.newest_number,
    },
  };
}

const fieldsOf = (form: Form) => ({
  set_name: form.name.trim(),
  set_generation: Number(form.generation),
  set_department: form.department.trim(),
});

/**
 * One member of the roster: members.update and members.remove. Their position is
 * changed on the organisation chart, and their rights on 권한.
 */
export function MemberEditor({
  id,
  name,
  onSaved,
  onRemoved,
  onClose,
}: {
  id: string;
  name: string;
  onSaved: () => void;
  onRemoved: () => void;
  onClose: () => void;
}) {
  const { before, form, set, problem } = useEditForm<Form>(null, () => readMember(id));

  const save = async (): Promise<EditOutcome> => {
    if (!form || !before) return NOT_READ;
    if (!form.name.trim()) return "이름을 입력해 주세요.";
    if (!/^\d+$/.test(form.generation.trim())) return "가입 기수를 숫자로 입력해 주세요. 예: 9";
    const grade = form.grade !== before.grade || form.pinned !== before.pinned;
    const change = {
      ...changedArgs(fieldsOf(before), fieldsOf(form)),
      ...(grade ? { set_grade: form.grade, set_grade_pinned: form.pinned } : {}),
    };
    if (Object.keys(change).length) {
      const result = await runOp("members.update", { members: [id], ...change });
      if (!result.ok) return result.message;
      forgetRoster();
    }
    onSaved();
    return null;
  };

  return (
    <EditorPeek
      title="학회원 수정"
      about={name}
      onSave={save}
      remove={{
        question: `${name}님을 명단에서 삭제하시겠습니까?`,
        consequence: async () => {
          const plan = await runOp<RemovalPlan>("members.remove", { members: [id], dry_run: true });
          return plan.ok ? { text: removalText(plan.data) } : { refused: plan.message };
        },
        run: async () => {
          const result = await runOp("members.remove", { members: [id] });
          if (!result.ok) return result.message;
          forgetRoster();
          onRemoved();
          return null;
        },
      }}
      onClose={onClose}
    >
      <EditFields form={form} problem={problem}>
        {(now) => (
          <>
            <FieldPair>
              <TextField
                label="이름"
                value={now.name}
                onChange={(event) => set({ name: event.target.value })}
              />
              <TextField
                label="가입 기수"
                inputMode="numeric"
                value={now.generation}
                onChange={(event) => set({ generation: event.target.value })}
              />
            </FieldPair>
            <FieldPair stack>
              <TextField
                label="학과"
                value={now.department}
                onChange={(event) => set({ department: event.target.value })}
              />
              <GradeFields
                grade={now.grade}
                pinned={now.pinned}
                generation={Number(now.generation)}
                newest={now.newest}
                onChange={set}
              />
            </FieldPair>
            {before && (now.grade === "ob") !== (before.grade === "ob") ? (
              <p className="text-small text-muted">
                저장 시 이 학회원의 기본 권한이{" "}
                {accessLabel(now.grade === "ob" ? "external" : "general")}
                으로 변경됩니다.
              </p>
            ) : null}
          </>
        )}
      </EditFields>
    </EditorPeek>
  );
}
