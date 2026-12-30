"use client";

import { EditFields, FieldPair, textFields } from "@/components/edit/EditFields";
import { EditorPeek } from "@/components/edit/EditorPeek";
import { NOT_READ, useEditForm } from "@/components/edit/use-edit-form";
import { useRosterOperations } from "@/components/edit/use-roster-operations";
import { CheckboxField, SelectField } from "@/components/ui/fields";
import { accessLabel, accessOfTitle } from "@/lib/access/rights";
import {
  type Holder,
  type MemberForm,
  memberProblem,
  memberSteps,
  type RemovalPlan,
  removalText,
  replacedBy,
} from "@/lib/manage/member-edits";
import { POSITION_TITLES, type PositionTitle } from "@/lib/members/positions";
import { runOp } from "@/lib/ops/client";
import type { ActionResult } from "@/lib/result";

import { GradeFields } from "./GradeFields";

type Form = MemberForm & {
  /** The newest generation on the roster, by which older ones are OB. */
  newest: number;
  /** The generation in office ("8기"), whose positions are the current ones, and who holds each. */
  office: string;
  holders: Holder[];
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
    runOp<{ generation: string; newest_number: number; positions: Holder[] }>("positions.list", {}),
  ]);
  if (!member.ok) return member;
  if (!positions.ok) return positions;
  const { data } = member;
  const { generation: office, newest_number: newest, positions: holders } = positions.data;
  return {
    ok: true,
    message: "",
    data: {
      name: data.name,
      generation: String(data.generation_number),
      department: data.department,
      grade: data.grade,
      pinned: data.grade_pinned,
      title: (holders.find((row) => row.member.id === id)?.title ?? "") as Form["title"],
      together: false,
      newest,
      office,
      holders,
    },
  };
}

/**
 * One member of the roster, with their position in the generation in office. What the
 * change means for their rights is said here; the rights are changed on 권한.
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
  const { save } = useRosterOperations(onSaved);
  const { removal } = useRosterOperations(onRemoved);

  return (
    <EditorPeek
      title="학회원 수정"
      about={name}
      onSave={async () =>
        !form || !before
          ? NOT_READ
          : (memberProblem(form) ?? (await save(memberSteps(id, before, form))))
      }
      remove={removal<RemovalPlan>({
        question: `${name}님을 명단에서 삭제하시겠습니까?`,
        step: { name: "members.remove", args: { members: [id] } },
        consequence: removalText,
      })}
      onClose={onClose}
    >
      <EditFields form={form} problem={problem}>
        {(now) => {
          const text = textFields<Form>(now, set);
          return (
            <>
              <FieldPair>
                {text("name", "이름")}
                {text("generation", "가입 기수", { inputMode: "numeric" })}
              </FieldPair>
              {text("department", "학과")}
              <FieldPair stack>
                <GradeFields
                  grade={now.grade}
                  pinned={now.pinned}
                  generation={Number(now.generation)}
                  newest={now.newest}
                  onChange={set}
                />
                <TitleFields id={id} now={now} before={before?.title ?? ""} onChange={set} />
              </FieldPair>
              {before && (now.grade === "ob") !== (before.grade === "ob") ? (
                <p className="text-small text-muted">
                  저장 시 이 학회원의 기본 권한이{" "}
                  {accessLabel(now.grade === "ob" ? "external" : "general")}
                  으로 변경됩니다.
                </p>
              ) : null}
            </>
          );
        }}
      </EditFields>
    </EditorPeek>
  );
}

/** The position in the generation in office, and for one that somebody holds whether they keep it too. */
function TitleFields({
  id,
  now,
  before,
  onChange,
}: {
  id: string;
  now: Form;
  before: Form["title"];
  onChange: (change: Partial<Form>) => void;
}) {
  const others = now.title === before ? [] : replacedBy(id, now.title, now.holders);
  const access = accessOfTitle(now.title);
  return (
    <div className="grid content-start gap-2.5">
      <SelectField
        label={`${now.office} 직책`}
        value={now.title}
        onChange={(event) =>
          onChange({ title: event.target.value as PositionTitle | "", together: false })
        }
      >
        <option value="">없음</option>
        {POSITION_TITLES.map((title) => (
          <option key={title}>{title}</option>
        ))}
      </SelectField>
      {others.length ? (
        <CheckboxField
          label={`${others.map(({ member }) => member.name).join(", ")}님과 공동 담당`}
          checked={now.together}
          onChange={(event) => onChange({ together: event.target.checked })}
        />
      ) : null}
      {access && now.title !== before ? (
        <p className="text-small text-muted">{accessLabel(access)}이 함께 배정됩니다.</p>
      ) : null}
    </div>
  );
}
