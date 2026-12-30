"use client";

import { SelectField, TextField } from "@/components/admin/ui";
import { EditFields, FieldPair } from "@/components/edit/EditFields";
import { EditorPeek, type EditOutcome } from "@/components/edit/EditorPeek";
import { PeopleInput } from "@/components/edit/PeopleInput";
import { NOT_READ, useEditForm } from "@/components/edit/use-edit-form";
import { formatPoints } from "@/lib/activity/calendar";
import type { Person } from "@/lib/members/people";
import { runOp } from "@/lib/ops/client";

/** Given or taken by an amount of one's own, before the rules that have a fixed one. */
const BONUS = "bonus";
const PENALTY = "penalty";

/** Whom at once, as the operation's selector takes them. */
const GROUPS: Record<string, { label: string; args: Record<string, unknown> }> = {
  all: { label: "전원", args: { all: true } },
  junior: { label: "주니어 전원", args: { grade: "junior" } },
  senior: { label: "시니어 전원", args: { grade: "senior" } },
};

type Rule = { code: string; label: string; points: number; attendance?: string };
type Form = {
  to: string;
  people: Person[];
  kind: string;
  amount: string;
  title: string;
  date: string;
  /** Those an officer gives by hand; the rest are worked out from attendance. */
  rules: Rule[];
};

/** Points given to some members at once, with one reason: points.add. */
export function GivePointsEditor({
  to = [],
  date,
  onSaved,
  onClose,
}: {
  /** Whom to begin with. */
  to?: Person[];
  /** The day to begin with. */
  date: string;
  onSaved: () => void;
  onClose: () => void;
}) {
  const { form, set, problem } = useEditForm<Form>(null, async () => {
    const result = await runOp<{ rules: Rule[] }>("points.rules", {});
    if (!result.ok) return result;
    return {
      ok: true,
      message: "",
      data: {
        to: "",
        people: to,
        kind: BONUS,
        amount: "1",
        title: "",
        date,
        rules: result.data.rules.filter(
          (rule) => !rule.attendance && !rule.code.startsWith("manual_"),
        ),
      },
    };
  });

  const save = async (): Promise<EditOutcome> => {
    if (!form) return NOT_READ;
    if (!form.to && !form.people.length) return "점수를 부여할 학회원을 선택해 주세요.";
    const amount = Number(form.amount);
    const byHand = form.kind === BONUS || form.kind === PENALTY;
    if (byHand && !(amount > 0 && Number.isInteger(amount * 2)))
      return "점수는 0.5 단위로 입력해 주세요. 예: 1.5";
    if (!byHand && !(amount > 0 && Number.isInteger(amount)))
      return "횟수를 1 이상으로 입력해 주세요.";
    if (!form.title.trim()) return "사유를 입력해 주세요.";
    if (!form.date) return "날짜를 선택해 주세요.";
    const result = await runOp("points.add", {
      ...(form.to ? GROUPS[form.to].args : { members: form.people.map((person) => person.ref) }),
      ...(byHand
        ? { points: form.kind === PENALTY ? -amount : amount }
        : { rule: form.kind, quantity: amount }),
      title: form.title.trim(),
      date: form.date,
    });
    if (!result.ok) return result.message;
    onSaved();
    return null;
  };

  return (
    <EditorPeek title="활동 점수 부여" onSave={save} onClose={onClose}>
      <EditFields form={form} problem={problem}>
        {(now) => (
          <>
            <SelectField
              label="대상"
              value={now.to}
              onChange={(event) => set({ to: event.target.value })}
            >
              <option value="">이름으로 선택</option>
              {Object.entries(GROUPS).map(([value, { label }]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </SelectField>
            {now.to ? null : (
              <PeopleInput
                label="학회원"
                value={now.people}
                onChange={(people) => set({ people })}
              />
            )}
            <FieldPair>
              <SelectField
                label="종류"
                value={now.kind}
                onChange={(event) => set({ kind: event.target.value, amount: "1" })}
              >
                <option value={BONUS}>가점</option>
                <option value={PENALTY}>감점</option>
                {now.rules.map((rule) => (
                  <option key={rule.code} value={rule.code}>
                    {`${rule.label} (${formatPoints(rule.points)}점)`}
                  </option>
                ))}
              </SelectField>
              <TextField
                label={now.kind === BONUS || now.kind === PENALTY ? "점수" : "횟수"}
                inputMode="decimal"
                value={now.amount}
                onChange={(event) => set({ amount: event.target.value })}
              />
            </FieldPair>
            <TextField
              label="사유"
              value={now.title}
              onChange={(event) => set({ title: event.target.value })}
            />
            <TextField
              label="날짜"
              type="date"
              value={now.date}
              onChange={(event) => set({ date: event.target.value })}
            />
          </>
        )}
      </EditFields>
    </EditorPeek>
  );
}
