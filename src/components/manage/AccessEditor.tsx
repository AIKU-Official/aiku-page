"use client";

import { useState } from "react";

import { EditorPeek } from "@/components/edit/EditorPeek";
import { PeopleInput } from "@/components/edit/PeopleInput";
import { useOperations } from "@/components/edit/use-operations";
import { useRosterOperations } from "@/components/edit/use-roster-operations";
import { SelectField } from "@/components/ui/fields";
import {
  ACCESS_NAMES,
  accessLabel,
  GIVEN_ACCESS,
  type GivenAccess,
  isTermLevel,
} from "@/lib/access/rights";
import { type AccessHolder } from "@/lib/members/access";
import type { Person } from "@/lib/members/people";
import { positionLabel } from "@/lib/members/positions";
import type { Step } from "@/lib/ops/steps";

type Panel = { onSaved: () => void; onClose: () => void };

/** How long a right lasts, and what goes with giving it. */
const termOf = (level: GivenAccess, term?: string | null) =>
  isTermLevel(level)
    ? `${term ?? "배정된 기수"}의 재임 기간에 유효하며, 그다음 기수의 권한 전환일에 해제됩니다.`
    : "다시 변경하기 전까지 유지됩니다. 등급이 OB로 변경되면 외부, OB에서 변경되면 일반 권한으로 자동 전환됩니다.";

const setAccess = (members: string[], level: GivenAccess): Step[] => [
  { name: "access.set", args: { members, level } },
];

/** Gives one right to members, from the "+" in its layer. */
export function GiveAccess({ level, onSaved, onClose }: Panel & { level: GivenAccess }) {
  const [people, setPeople] = useState<Person[]>([]);
  const { save } = useRosterOperations(onSaved);
  return (
    <EditorPeek
      title={`${accessLabel(level)} 배정`}
      words={{ save: "배정" }}
      onSave={async () =>
        people.length
          ? save(
              setAccess(
                people.map(({ ref }) => ref),
                level,
              ),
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
  const { save } = useRosterOperations(onSaved);
  return (
    <EditorPeek
      title="권한 변경"
      about={[member.name, member.generation, ...member.positions.map(positionLabel)].join(" · ")}
      onSave={() => save(level === member.level ? [] : setAccess([member.id], level))}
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
        {termOf(level, member.term)}
        {member.next_level && !isTermLevel(level)
          ? " 다음 기수에 배정된 권한도 함께 해제됩니다."
          : ""}
      </p>
    </EditorPeek>
  );
}

/** Hands the root's rights over (roots.transfer), which only they can do and nobody else can undo. */
export function TransferRoot({ onClose }: Pick<Panel, "onClose">) {
  const [people, setPeople] = useState<Person[]>([]);
  const [to] = people;
  // Every page and the menu are then an officer's or a member's.
  const { save, confirmation } = useOperations(() => window.location.assign("/manage"));
  const transfer: Step = { name: "roots.transfer", args: { member: to?.ref } };
  const { question, consequence } = confirmation({
    question: "루트 권한을 이전하시겠습니까?",
    step: transfer,
    consequence: () =>
      `${to?.name}님에게 루트 권한이 이전되며, 본인은 루트 권한을 상실합니다. 이후 관리자 페이지는 이용할 수 없으며, ${to?.name}님만 권한을 다시 이전할 수 있습니다.`,
  });
  return (
    <EditorPeek
      title="루트 권한 이전"
      words={{ save: "이전" }}
      confirm={{
        question,
        consequence: async () =>
          to ? consequence() : { refused: "루트 권한을 이전받을 학회원을 선택해 주세요." },
      }}
      onSave={() => save([transfer])}
      onClose={onClose}
    >
      <PeopleInput label="이전받을 학회원" value={people} onChange={setPeople} max={1} />
      <p className="text-small text-muted">
        루트는 한 명이며, 루트 본인이 다른 학회원에게 이전하는 방식으로만 변경됩니다.
      </p>
    </EditorPeek>
  );
}
