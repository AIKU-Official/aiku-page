"use client";

import { Checkbox, SelectField, TextField } from "@/components/admin/ui";
import { EditFields, FieldPair } from "@/components/edit/EditFields";
import { EditorPeek, type EditOutcome } from "@/components/edit/EditorPeek";
import { forgetRoster } from "@/components/edit/PeopleInput";
import { changedArgs, NOT_READ, useEditForm } from "@/components/edit/use-edit-form";
import type { ActionResult } from "@/lib/actions/result";
import { POSITION_TITLES, type PositionTitle } from "@/lib/members/positions";
import { POSITION_CODES, removalText, type RemovalPlan } from "@/lib/members/roster-edits";
import { runOp } from "@/lib/ops/client";

import { GradeFields } from "./GradeFields";

type Form = {
  name: string;
  generation: string;
  department: string;
  grade: string;
  pinned: boolean;
  /** Their position in the newest generation, "" for none. */
  title: string;
  /** Whoever holds it now keeps it too. */
  together: boolean;
  /** The newest generation, whose positions are the current ones, and who holds each. */
  newest: number;
  holders: { title: string; member: { id: string; name: string } }[];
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
    runOp<{ generation: string; positions: Form["holders"] }>("positions.list", {}),
  ]);
  if (!member.ok) return member;
  if (!positions.ok) return positions;
  const { data } = member;
  const holders = positions.data.positions;
  return {
    ok: true,
    message: "",
    data: {
      name: data.name,
      generation: String(data.generation_number),
      department: data.department,
      grade: data.grade,
      pinned: data.grade_pinned,
      title: holders.find((row) => row.member.id === id)?.title ?? "",
      together: false,
      newest: parseInt(positions.data.generation, 10),
      holders,
    },
  };
}

const fieldsOf = (form: Form) => ({
  set_name: form.name.trim(),
  set_generation: Number(form.generation),
  set_department: form.department.trim(),
});

/**
 * One member of the roster: members.update and members.remove, with their position
 * in the newest generation (positions.*).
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
  const others = form?.title
    ? form.holders.filter((row) => row.title === form.title && row.member.id !== id)
    : [];

  const save = async (): Promise<EditOutcome> => {
    if (!form || !before) return NOT_READ;
    if (!form.name.trim()) return "이름을 적어 주세요.";
    if (!/^\d+$/.test(form.generation.trim())) return "가입 기수를 숫자로 적어 주세요. 예: 9";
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
    if (form.title !== before.title) {
      // The new one first: giving up one's own position may take the right to give another.
      if (form.title) {
        const result = await runOp("positions.set", {
          member: id,
          title: POSITION_CODES[form.title as PositionTitle],
          keep_others: form.together,
        });
        if (!result.ok) return result.message;
      }
      if (before.title) {
        const result = await runOp("positions.remove", {
          member: id,
          title: POSITION_CODES[before.title as PositionTitle],
        });
        if (!result.ok) return result.message;
      }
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
        question: `${name}님을 명단에서 삭제할까요?`,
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
            <TextField
              label="학과"
              value={now.department}
              onChange={(event) => set({ department: event.target.value })}
            />
            <FieldPair stack>
              <GradeFields
                grade={now.grade}
                pinned={now.pinned}
                generation={Number(now.generation)}
                newest={now.newest}
                onChange={set}
              />
              <div className="grid content-start gap-2.5">
                <SelectField
                  label={`${now.newest}기 직책`}
                  value={now.title}
                  onChange={(event) => set({ title: event.target.value, together: false })}
                >
                  <option value="">없음</option>
                  {POSITION_TITLES.map((title) => (
                    <option key={title}>{title}</option>
                  ))}
                </SelectField>
                {others.length && now.title !== before?.title ? (
                  <>
                    <p className="text-small text-muted">
                      {now.together
                        ? `${others.map((row) => row.member.name).join(", ")}님과 함께 맡습니다.`
                        : `지금 맡은 ${others.map((row) => row.member.name).join(", ")}님은 해제됩니다.`}
                    </p>
                    <label className="flex cursor-pointer items-center gap-2 text-small text-body">
                      <Checkbox
                        checked={now.together}
                        onChange={(event) => set({ together: event.target.checked })}
                      />
                      함께 맡기
                    </label>
                  </>
                ) : null}
              </div>
            </FieldPair>
          </>
        )}
      </EditFields>
    </EditorPeek>
  );
}
