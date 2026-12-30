"use client";

import { useState } from "react";

import { SelectField } from "@/components/admin/ui";
import { EditorPeek, type EditOutcome } from "@/components/edit/EditorPeek";
import { PeopleInput } from "@/components/edit/PeopleInput";
import {
  ACCESS_NAMES,
  type AccessHolder,
  accessLabel,
  type AccessLevel,
  GIVEN_ACCESS,
  type GivenAccess,
  isAdminLevel,
  isTermLevel,
} from "@/lib/members/access";
import type { Person } from "@/lib/members/people";
import { runOp } from "@/lib/ops/client";

type Panel = { onSaved: () => void; onClose: () => void };

/** How long a right lasts, and what goes with giving it. */
const termOf = (level: GivenAccess) =>
  isTermLevel(level)
    ? "현재 기수의 재임 기간에 유효하며, 차기 기수의 권한 전환일에 해제됩니다."
    : "다시 변경하기 전까지 유지됩니다. 등급이 OB로 변경되면 외부, OB에서 변경되면 일반 권한으로 자동 전환됩니다.";

/** access.set. Whoever gave up their own right to these pages is led out of them. */
async function setAccess(
  members: string[],
  level: GivenAccess,
  onSaved: () => void,
): Promise<EditOutcome> {
  const result = await runOp<{ your_access?: { after: AccessLevel } }>("access.set", {
    members,
    level,
  });
  if (!result.ok) return result.message;
  const mine = result.data.your_access?.after;
  if (mine && !isAdminLevel(mine)) window.location.assign("/");
  else onSaved();
  return null;
}

/** Gives one right to members, from the "+" in its layer. */
export function GiveAccess({ level, onSaved, onClose }: Panel & { level: GivenAccess }) {
  const [people, setPeople] = useState<Person[]>([]);
  return (
    <EditorPeek
      title={`${accessLabel(level)} 배정`}
      words={{ save: "배정" }}
      onSave={async () =>
        people.length
          ? setAccess(
              people.map(({ ref }) => ref),
              level,
              onSaved,
            )
          : "권한을 배정할 학회원을 선택해 주세요."
      }
      onClose={onClose}
    >
      <PeopleInput label="학회원" value={people} onChange={setPeople} />
      <p className="text-small text-muted">
        선택한 학회원의 기존 권한 대신 {accessLabel(level)}이 배정됩니다. {termOf(level)}
      </p>
    </EditorPeek>
  );
}

/** Changes one member's right, from their name in a layer. */
export function MemberAccess({ member, onSaved, onClose }: Panel & { member: AccessHolder }) {
  const [level, setLevel] = useState(member.level as GivenAccess);
  return (
    <EditorPeek
      title="권한 변경"
      about={[member.name, member.generation, ...member.titles].join(" · ")}
      onSave={async () => (level === member.level ? null : setAccess([member.id], level, onSaved))}
      onClose={onClose}
    >
      <SelectField
        label="권한"
        value={level}
        onChange={(event) => setLevel(event.target.value as GivenAccess)}
      >
        {GIVEN_ACCESS.map((given) => (
          <option key={given} value={given}>
            {ACCESS_NAMES[given]}
          </option>
        ))}
      </SelectField>
      <p className="text-small text-muted">
        {termOf(level)}
        {member.next_level && !isTermLevel(level)
          ? " 권한 전환일에 적용될 예정이던 권한도 함께 해제됩니다."
          : ""}
      </p>
    </EditorPeek>
  );
}

/** Hands the root's rights over (roots.transfer), which only they can do and nobody else can undo. */
export function TransferRoot({ onClose }: Pick<Panel, "onClose">) {
  const [people, setPeople] = useState<Person[]>([]);
  const [to] = people;
  return (
    <EditorPeek
      title="루트 권한 이전"
      words={{ save: "이전" }}
      confirm={{
        question: "루트 권한을 이전하시겠습니까?",
        consequence: async () => {
          if (!to) return { refused: "루트 권한을 이전받을 학회원을 선택해 주세요." };
          const plan = await runOp("roots.transfer", { member: to.ref, dry_run: true });
          return plan.ok
            ? {
                text: `${to.name}님에게 루트 권한이 이전되며, 본인은 루트 권한을 상실합니다. 이후 관리자 페이지는 이용할 수 없으며, ${to.name}님만 권한을 다시 이전할 수 있습니다.`,
              }
            : { refused: plan.message };
        },
      }}
      onSave={async () => {
        const result = await runOp("roots.transfer", { member: to.ref });
        if (!result.ok) return result.message;
        // Every page and the menu are now an officer's or a member's.
        window.location.assign("/manage");
        return null;
      }}
      onClose={onClose}
    >
      <PeopleInput label="이전받을 학회원" value={people} onChange={setPeople} max={1} />
      <p className="text-small text-muted">
        루트는 한 명이며, 루트 본인이 다른 학회원에게 이전하는 방식으로만 변경됩니다.
      </p>
    </EditorPeek>
  );
}
