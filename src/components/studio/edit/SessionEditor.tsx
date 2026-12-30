"use client";

import { FieldPair, textFields } from "@/components/edit/EditFields";
import { EditorPeek } from "@/components/edit/EditorPeek";
import { PeopleInput } from "@/components/edit/PeopleInput";
import { useOperations } from "@/components/edit/use-operations";
import { ErrorNotice } from "@/components/ui/ErrorNotice";
import { CheckboxField, SelectField, TextField } from "@/components/ui/fields";
import { Loading } from "@/components/ui/Loading";
import type { EditableSession, KindRow } from "@/lib/studio/session-edits";
import {
  goesWithSessions,
  type NewSession,
  type SessionsRemoval,
  WEEKS,
} from "@/lib/studio/session-form";
import { formatDay } from "@/lib/time/days";
import { objectParticle } from "@/lib/ui/korean";

import { useSessionForm } from "./use-session-form";

/**
 * The one form for one entry of the calendar, new or not, whatever its kind: a
 * program session has a number, and its presenters where the program has a
 * schedule (by track where the run has tracks); every other entry has a name
 * and may last several days. Several weekly sessions are added at once only
 * when asked for. Saves through sessions.add, sessions.update and
 * sessions.remove, and through schedule.set where presenters change.
 */
export function SessionEditor({
  session,
  start = {},
  onSaved,
  onClose,
}: {
  /** The entry to change; null for a new one. */
  session: EditableSession | null;
  start?: NewSession;
  /** Reads the page again. Told the season new sessions went to, or that the entry is gone. */
  onSaved: (change: { season?: string; removed?: boolean }) => Promise<void>;
  onClose: () => void;
}) {
  const { form, set, kinds, kindsProblem, numbered, label, places, unread, moved, save } =
    useSessionForm(session, start, onSaved);
  const { removal } = useOperations(() => onSaved({ removed: true }));
  const { kind, weeks, people, following } = form;
  const text = textFields(form, set);
  const name = session ? (numbered ? `${label} ${session.title}` : session.title) : "";

  return (
    <EditorPeek
      title={`${start.kind || session?.number ? "회차" : "일정"} ${session ? "수정" : "추가"}`}
      about={session ? `${name} · ${formatDay(session.date)}` : start.label}
      onSave={save}
      remove={
        session
          ? removal<SessionsRemoval>({
              question: `${name}${objectParticle(name)} 삭제하시겠습니까?`,
              step: { name: "sessions.remove", args: { session: session.id } },
              consequence: goesWithSessions,
            })
          : undefined
      }
      onClose={onClose}
    >
      {start.kind || (session && numbered) ? null : (
        <KindField
          // A kind is changed only among those without numbers: a numbered session belongs to its run.
          kinds={kinds.filter((row) => !session || !row.numbered)}
          problem={kindsProblem}
          value={kind}
          onChange={(code) => set({ kind: code })}
        />
      )}
      {numbered ? (
        <FieldPair>
          {text("number", weeks === null ? "회차" : "시작 회차", {
            type: "number",
            min: 1,
            inputMode: "numeric",
            placeholder: session ? undefined : "다음 회차",
          })}
          {text("date", weeks === null ? "날짜" : "첫 날짜", { type: "date" })}
        </FieldPair>
      ) : kind ? (
        <>
          {text("title", "이름", { maxLength: 200, placeholder: "예: 개강총회" })}
          <FieldPair>
            {text("date", "날짜", { type: "date" })}
            {text("until", "종료일 (선택)", { type: "date", min: form.date || undefined })}
          </FieldPair>
        </>
      ) : null}
      {unread?.problem ? (
        <ErrorNotice>발표자를 불러오지 못했습니다. {unread.problem}</ErrorNotice>
      ) : unread ? (
        <Loading className="text-small">발표자를 불러오는 중입니다…</Loading>
      ) : null}
      {places.map((place) => (
        <PeopleInput
          key={place}
          label={place ? `${place} 발표자` : "발표자"}
          guests
          value={people[place] ?? []}
          onChange={(next) => set({ people: { ...people, [place]: next } })}
        />
      ))}
      {kind ? text("note", "비고 (선택)", { maxLength: 200, placeholder: "예: 뒤풀이" }) : null}
      {numbered && !session ? (
        <div className="grid gap-4">
          <CheckboxField
            label="매주 여러 회차 일괄 추가"
            checked={weeks !== null}
            onChange={(event) => set({ weeks: event.target.checked ? String(WEEKS.min) : null })}
          />
          {weeks !== null ? (
            <TextField
              label="추가할 회차 수"
              type="number"
              min={WEEKS.min}
              max={WEEKS.max}
              inputMode="numeric"
              value={weeks}
              onChange={(event) => set({ weeks: event.target.value })}
            />
          ) : null}
        </div>
      ) : null}
      {numbered && moved ? (
        <CheckboxField
          label={`이후 회차도 모두 ${Math.abs(moved)}일 ${moved > 0 ? "연기" : "앞당김"}`}
          checked={following}
          onChange={(event) => set({ following: event.target.checked })}
        />
      ) : null}
    </EditorPeek>
  );
}

/** The kinds of entry, by the program each belongs to; with a `problem`, why they are not there. */
function KindField({
  kinds,
  problem,
  value,
  onChange,
}: {
  kinds: KindRow[];
  problem: string | null;
  value: string;
  onChange: (code: string) => void;
}) {
  const groups = [...new Set(kinds.map((row) => row.program_name))];
  if (problem) return <ErrorNotice>종류를 불러오지 못했습니다. {problem}</ErrorNotice>;
  return (
    <SelectField
      label="종류"
      required
      value={value}
      onChange={(event) => onChange(event.target.value)}
    >
      <option value="" disabled>
        {kinds.length ? "선택" : "불러오는 중입니다…"}
      </option>
      {groups.map((group) => {
        const rows = kinds.filter((row) => row.program_name === group);
        const options = rows.map((row) => (
          <option key={row.code} value={row.code}>
            {row.label}
          </option>
        ));
        // A program that is its own only kind needs no heading over it.
        return group && rows.length > 1 ? (
          <optgroup key={group} label={group}>
            {options}
          </optgroup>
        ) : (
          options
        );
      })}
    </SelectField>
  );
}
