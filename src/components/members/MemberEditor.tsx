"use client";

import { CheckboxField, SelectField, TextField } from "@/components/admin/ui";
import { EditFields, FieldPair } from "@/components/edit/EditFields";
import { EditorPeek, type EditOutcome } from "@/components/edit/EditorPeek";
import { forgetRoster } from "@/components/edit/PeopleInput";
import { changedArgs, NOT_READ, useEditForm } from "@/components/edit/use-edit-form";
import type { ActionResult } from "@/lib/actions/result";
import { isDepartmentMember, POSITION_TITLES, type PositionTitle } from "@/lib/members/positions";
import {
  ACCESS_LABELS,
  type GivenAccess,
  POSITION_CODES,
  removalText,
  type RemovalPlan,
} from "@/lib/members/roster-edits";
import { runOp, useCan } from "@/lib/ops/client";

import { GradeFields } from "./GradeFields";

type Form = {
  name: string;
  generation: string;
  department: string;
  grade: string;
  pinned: boolean;
  /** Their position in the generation in office, "" for none. */
  title: string;
  /** Whoever holds it now keeps it too. */
  together: boolean;
  /** The rights given apart from the position, "" for none. */
  access: GivenAccess | "";
  /** The newest generation on the roster, by which older ones are OB. */
  newest: number;
  /** The generation in office, whose positions are the current ones, and who holds each. */
  office: number;
  holders: { title: string; member: { id: string; name: string } }[];
};

async function readMember(id: string): Promise<ActionResult<Form>> {
  const [member, positions, access] = await Promise.all([
    runOp<{
      name: string;
      generation_number: number;
      department: string;
      grade: string;
      grade_pinned: boolean;
    }>("members.get", { member: id }),
    runOp<{ generation: string; newest_number: number; positions: Form["holders"] }>(
      "positions.list",
      {},
    ),
    runOp<{
      members: { id: string; root: boolean; granted: Exclude<GivenAccess, "root"> | null }[];
    }>("access.list", {}),
  ]);
  if (!member.ok) return member;
  if (!positions.ok) return positions;
  if (!access.ok) return access;
  const { data } = member;
  const given = access.data.members.find((row) => row.id === id);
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
      access: given?.root ? "root" : (given?.granted ?? ""),
      newest: positions.data.newest_number,
      office: parseInt(positions.data.generation, 10),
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
 * in the generation in office (positions.*) and the rights they have apart from it
 * (access.set). The root alone sees 루트 권한 there, which hands their own over
 * (roots.transfer) and is asked about first.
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
  const can = useCan();
  const { before, form, set, problem } = useEditForm<Form>(null, () => readMember(id));
  // A department has several members: nobody gives way to another one.
  const others =
    form?.title && !isDepartmentMember(form.title)
      ? form.holders.filter((row) => row.title === form.title && row.member.id !== id)
      : [];

  const toRoot = form?.access === "root" && before?.access !== "root";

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
    if (form.title !== before.title) {
      // The new one first: giving up one's own position may take the right to give another.
      if (form.title) {
        const result = await runOp("positions.set", {
          member: id,
          title: POSITION_CODES[form.title as PositionTitle],
          keep_others: form.together || isDepartmentMember(form.title),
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
    if (form.access !== before.access && form.access !== "root") {
      const result = await runOp("access.set", { members: [id], level: form.access || "none" });
      if (!result.ok) return result.message;
    }
    if (toRoot) {
      const result = await runOp("roots.transfer", { member: id });
      if (!result.ok) return result.message;
      // Every page and the menu are now an officer's or a member's.
      window.location.assign("/manage");
      return null;
    }
    onSaved();
    return null;
  };

  return (
    <EditorPeek
      title="학회원 수정"
      about={name}
      onSave={save}
      confirm={
        toRoot
          ? {
              question: "루트 권한을 이전하시겠습니까?",
              action: "이전",
              consequence: async () => {
                const plan = await runOp("roots.transfer", { member: id, dry_run: true });
                return plan.ok
                  ? {
                      text: `${name}님에게 루트 권한이 이전되며, 본인은 루트 권한을 상실합니다. 이후 관리자 페이지는 이용할 수 없으며, ${name}님만 권한을 다시 이전할 수 있습니다.`,
                    }
                  : { refused: plan.message };
              },
            }
          : undefined
      }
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
                  label={`${now.office}기 직책`}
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
                        ? `${others.map((row) => row.member.name).join(", ")}님과 공동으로 담당합니다.`
                        : `현재 담당자 ${others.map((row) => row.member.name).join(", ")}님은 해제됩니다.`}
                    </p>
                    <CheckboxField
                      label="공동 담당"
                      checked={now.together}
                      onChange={(event) => set({ together: event.target.checked })}
                    />
                  </>
                ) : null}
              </div>
            </FieldPair>
            <div className="grid gap-2.5">
              <SelectField
                label="권한"
                value={now.access}
                disabled={before?.access === "root" || !can("access:write")}
                onChange={(event) => set({ access: event.target.value as Form["access"] })}
              >
                <option value="">직책에 따름</option>
                <option value="president">{ACCESS_LABELS.president}</option>
                <option value="tech">{ACCESS_LABELS.tech}</option>
                <option value="recruiting">{ACCESS_LABELS.recruiting}</option>
                {before?.access === "root" || can("roots:write") ? (
                  <option value="root">{ACCESS_LABELS.root}</option>
                ) : null}
              </SelectField>
              <p className="text-small text-muted">
                {before?.access === "root"
                  ? "루트 권한은 루트가 다른 학회원에게 이전하는 방식으로만 변경됩니다."
                  : now.access === "root"
                    ? "저장 시 본인의 루트 권한이 이 학회원에게 이전됩니다."
                    : now.access
                      ? `${now.office}기 재임 기간에 유효하며, 차기 기수의 권한 전환일에 자동으로 해제됩니다.`
                      : "회장, 부회장, 기술학술부장은 직책에 따른 권한을 가지며, 그 외 직책에는 별도 권한이 없습니다."}
              </p>
            </div>
          </>
        )}
      </EditFields>
    </EditorPeek>
  );
}
