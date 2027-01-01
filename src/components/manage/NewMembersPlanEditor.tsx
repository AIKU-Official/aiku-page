"use client";

import { type ClipboardEvent, type KeyboardEvent, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { EditorPeek } from "@/components/edit/EditorPeek";
import { useOperations } from "@/components/edit/use-operations";
import { SelectField, TextField } from "@/components/ui/fields";
import { IconButton } from "@/components/ui/IconButton";
import { MinusIcon, PlusIcon } from "@/components/ui/icons";
import {
  addRow,
  changeRow,
  ENTRY_GRADES,
  namelessRow,
  type NewMember,
  type NewMemberColumn,
  openingRows,
  pasted,
  removeRow,
  typedRows,
} from "@/lib/manage/new-members";
import type { Transition } from "@/lib/manage/transition";
import { ROSTER_GRADE_LABELS } from "@/lib/members/grades";

const COLUMNS =
  "grid grid-cols-[1.5rem_minmax(0,2fr)_minmax(0,3fr)_7rem_2rem] items-center gap-2 max-sm:grid-cols-[minmax(0,4fr)_minmax(0,5fr)_6.5rem_1.75rem] max-sm:gap-1.5";

const ROW_BUTTON = "border border-line text-ink max-sm:!size-7";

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
  const [rows, setRows] = useState(() => openingRows(new_members));
  const list = useRef<HTMLOListElement>(null);
  const { save } = useOperations(onSaved);
  const typed = typedRows(rows);
  const seniors = typed.filter(({ grade }) => grade === "senior").length;

  const change = (at: number, part: Partial<NewMember>) =>
    setRows((now) => changeRow(now, at, part));
  const focus = (at: number, column: NewMemberColumn) =>
    list.current?.querySelector<HTMLElement>(`[data-cell="${column}-${at}"]`)?.focus();
  /** A row more, and the cursor in it. */
  const extend = (column: NewMemberColumn) => {
    flushSync(() => setRows(addRow));
    focus(rows.length, column);
  };
  const cell = (at: number, column: NewMemberColumn) => ({
    hideLabel: true,
    value: rows[at][column],
    maxLength: 100,
    autoComplete: "off",
    "data-cell": `${column}-${at}`,
    onChange: (event: { target: { value: string } }) =>
      change(at, { [column]: event.target.value }),
    onPaste: (event: ClipboardEvent) => {
      const filled = pasted(rows, at, column, event.clipboardData.getData("text/plain"));
      if (!filled) return;
      event.preventDefault();
      setRows(filled);
    },
    // Enter goes to the same cell of the next row, made when there is none; while a syllable is put together it ends that.
    onKeyDown: (event: KeyboardEvent) => {
      if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
      event.preventDefault();
      if (at + 1 < rows.length) focus(at + 1, column);
      else extend(column);
    },
  });

  return (
    <EditorPeek
      title={`${number}기 신입 회원 명단`}
      about={`주니어 ${typed.length - seniors}명 · 시니어 ${seniors}명`}
      width="max-w-[720px]"
      onSave={async () => {
        const nameless = namelessRow(rows);
        return nameless
          ? `${nameless}번째 행의 이름을 입력해 주세요.`
          : save([{ name: "transition.members_set", args: { rows: typed } }]);
      }}
      onClose={onClose}
    >
      <p className="text-small text-pretty text-muted">
        스프레드시트에서 복사한 이름, 학과, 직급을 표에 그대로 붙여넣을 수 있습니다. 명단은 전환을
        실행할 때까지 공개되지 않습니다.
      </p>
      <div>
        <div aria-hidden="true" className={`${COLUMNS} pb-2 text-label text-muted`}>
          <span className="max-sm:hidden" />
          <span>이름</span>
          <span>학과 (선택)</span>
          <span>직급</span>
        </div>
        <ol ref={list} className="grid gap-2">
          {rows.map((row, at) => (
            <li key={at} className={COLUMNS}>
              <span className="text-small text-muted tabular-nums max-sm:hidden">{at + 1}</span>
              <TextField label={`${at + 1}행 이름`} {...cell(at, "name")} />
              <TextField label={`${at + 1}행 학과`} {...cell(at, "department")} />
              <SelectField
                label={`${at + 1}행 직급`}
                hideLabel
                value={row.grade}
                onChange={(event) =>
                  change(at, { grade: event.target.value as NewMember["grade"] })
                }
              >
                {ENTRY_GRADES.map((grade) => (
                  <option key={grade} value={grade}>
                    {ROSTER_GRADE_LABELS[grade]}
                  </option>
                ))}
              </SelectField>
              <IconButton
                label={`${at + 1}행 삭제`}
                title="행 삭제"
                className={ROW_BUTTON}
                onClick={() => setRows((now) => removeRow(now, at))}
              >
                <MinusIcon className="size-4" />
              </IconButton>
            </li>
          ))}
        </ol>
        {/* Under the minus signs, where the next row comes. */}
        <div className="mt-2 flex justify-end">
          <IconButton
            label="행 추가"
            title="행 추가"
            className={ROW_BUTTON}
            onClick={() => extend("name")}
          >
            <PlusIcon className="size-4" />
          </IconButton>
        </div>
      </div>
    </EditorPeek>
  );
}
