"use client";

import { useState } from "react";

import { EditorPeek } from "@/components/edit/EditorPeek";
import { useOperations } from "@/components/edit/use-operations";
import { TextAreaField } from "@/components/ui/fields";
import { newMembersText, readNewMembers, type Transition } from "@/lib/manage/transition";

/** Who joins with the next generation, kept as a plan until the run (transition.members_set). */
export function NewMembersPlanEditor({
  transition: { generation_number: number, new_members },
  onSaved,
  onClose,
}: {
  transition: Transition;
  onSaved: () => void;
  onClose: () => void;
}) {
  const [text, setText] = useState(() => newMembersText(new_members));
  const { save } = useOperations(onSaved);
  const rows = readNewMembers(text);

  return (
    <EditorPeek
      title={`${number}기 신입 회원 명단`}
      about={`${rows.length}명`}
      onSave={() => save([{ name: "transition.members_set", args: { rows } }])}
      onClose={onClose}
    >
      <TextAreaField
        label="이름, 학과"
        rows={12}
        value={text}
        placeholder={"홍길동, 컴퓨터학과\n김철수, 통계학과"}
        onChange={(event) => setText(event.target.value)}
      />
      <p className="text-small text-pretty text-muted">
        한 줄에 한 명씩 입력합니다. 스프레드시트의 이름과 학과 열을 복사하여 붙여넣을 수 있으며
        학과는 생략할 수 있습니다. 전환을 실행하기 전까지 명단은 공개되지 않습니다.
      </p>
    </EditorPeek>
  );
}
