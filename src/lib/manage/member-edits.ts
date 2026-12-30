import { changedArgs } from "@/lib/ops/args";
import type { Step } from "@/lib/ops/steps";
import { isDepartmentMember, POSITION_CODES, type PositionTitle } from "@/lib/members/positions";

/**
 * What the editor of one member (MemberEditor) holds and what a save of it runs: the
 * roster facts are members.update's, the position positions.*'s. Whether they fit each
 * other is the database's to say (ops.member_conflicts), as for every other way in.
 */
/** A position in the generation in office, "" for none, and whether whoever holds it now keeps it too. */
export type PositionChoice = { title: PositionTitle | ""; together: boolean };

export type MemberForm = {
  name: string;
  generation: string;
  department: string;
  grade: string;
  pinned: boolean;
  /** Each position they hold in the generation in office, as a rule one, or none alone. */
  positions: PositionChoice[];
};

/** Whoever holds each position of the generation in office, as positions.list says. */
export type Holder = { title: string; member: { id: string; name: string } };

/** The positions `id` holds, for the form: a field for each, and an empty one without any. */
export function positionsOf(id: string, holders: readonly Holder[]): PositionChoice[] {
  const held = holders.filter((row) => row.member.id === id);
  return (held.length ? held : [{ title: "" }]).map((row) => ({
    title: row.title as PositionChoice["title"],
    together: false,
  }));
}

/** Whether a form has a position. */
export const hasPosition = (form: MemberForm, title: PositionChoice["title"]) =>
  form.positions.some((position) => position.title === title);

/** Who would give way to `id` in a position: nobody in a department's 부원, who are several. */
export const replacedBy = (
  id: string,
  title: PositionChoice["title"],
  holders: readonly Holder[],
) =>
  title && !isDepartmentMember(title)
    ? holders.filter((row) => row.title === title && row.member.id !== id)
    : [];

/** Why a form cannot be saved yet, or null. */
export function memberProblem(form: MemberForm): string | null {
  if (!form.name.trim()) return "이름을 입력해 주세요.";
  if (!/^\d+$/.test(form.generation.trim())) return "가입 기수를 숫자로 입력해 주세요. 예: 9";
  return null;
}

const fieldsOf = (form: MemberForm) => ({
  set_name: form.name.trim(),
  set_generation: Number(form.generation),
  set_department: form.department.trim(),
});

/** The operations that make `before` into `form`; none when nothing changed. */
export function memberSteps(id: string, before: MemberForm, form: MemberForm): Step[] {
  const change = {
    ...changedArgs(fieldsOf(before), fieldsOf(form)),
    ...(form.grade !== before.grade || form.pinned !== before.pinned
      ? { set_grade: form.grade, set_grade_pinned: form.pinned }
      : {}),
  };
  const steps: Step[] = Object.keys(change).length
    ? [{ name: "members.update", args: { members: [id], ...change } }]
    : [];
  // The new positions first: giving up one's own may take the right to give another.
  form.positions.forEach(({ title, together }, index) => {
    const twice = form.positions.findIndex((position) => position.title === title) < index;
    if (!title || twice || hasPosition(before, title)) return;
    steps.push({
      name: "positions.set",
      args: {
        member: id,
        title: POSITION_CODES[title],
        keep_others: together || isDepartmentMember(title),
      },
    });
  });
  for (const { title } of before.positions) {
    if (!title || hasPosition(form, title)) continue;
    steps.push({ name: "positions.remove", args: { member: id, title: POSITION_CODES[title] } });
  }
  return steps;
}

/** members.remove's plan for one member. */
export type RemovalPlan = {
  members: {
    deleted: { attendance: number; point_entries: number };
    kept_as_name: Record<string, number>;
  }[];
};

/** What goes with a member and what stays, for the question before the deletion. */
export function removalText({ members: [member] }: RemovalPlan): string {
  const { deleted, kept_as_name } = member;
  const records = [
    deleted.attendance ? `출결 ${deleted.attendance}건` : "",
    deleted.point_entries ? `활동 점수 ${deleted.point_entries}건` : "",
  ].filter(Boolean);
  const kept = Object.values(kept_as_name).reduce((sum, count) => sum + count, 0);
  return [
    `계정, 학번, 프로필, 직책${records.length ? `, ${records.join(", ")}` : ""}이 함께 삭제됩니다.`,
    kept ? `프로젝트, 발표, 소식, AIKUTHON 기록 ${kept}건에는 이름만 남습니다.` : "",
  ]
    .filter(Boolean)
    .join(" ");
}
