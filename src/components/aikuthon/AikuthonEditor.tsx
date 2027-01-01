"use client";

import { EditFields, FieldPair, textFields } from "@/components/edit/EditFields";
import { EditorPeek, type EditOutcome } from "@/components/edit/EditorPeek";
import { PeopleInput } from "@/components/edit/PeopleInput";
import { NOT_READ, useEditForm } from "@/components/edit/use-edit-form";
import { useOperations } from "@/components/edit/use-operations";
import { useSaveInParts } from "@/components/edit/use-save-in-parts";
import { CheckboxField, SelectField, TextAreaField } from "@/components/ui/fields";
import { KeywordInput } from "@/components/ui/KeywordInput";
import {
  addAikuthon,
  addedAikuthon,
  aikuthonForm,
  type AikuthonForm,
  aikuthonProblem,
  goesWithAikuthon,
  LIST_LIMITS,
  LIST_NAMES,
  type ListName,
  newAikuthon,
  revealAikuthon,
  setAikuthonPeople,
  type StoredAikuthon,
  updateAikuthon,
} from "@/lib/aikuthons/aikuthon-edits";
import { type TeamsAnswer, teamSizePhrase, teamSteps } from "@/lib/aikuthons/juniorthon";
import { AIKUTHON_FORMATS, AIKUTHON_KINDS } from "@/lib/aikuthons/kinds";
import { runOp } from "@/lib/ops/client";
import type { ActionResult } from "@/lib/result";
import { useToday } from "@/lib/time/use-today";
import { objectParticle } from "@/lib/ui/korean";

import { RevealField } from "./RevealField";
import { ScheduleFields } from "./ScheduleFields";
import { TeamsField } from "./TeamsField";
import { WinnersField } from "./WinnersField";

const LISTS: Record<ListName, { label: string; placeholder?: string }> = {
  tags: { label: "분야 태그", placeholder: "예: CV, Image Classification" },
  tracks: { label: "트랙 (선택)" },
  co_hosts: { label: "공동 주최 (선택)", placeholder: "예: YBIGTA" },
  supervisors: { label: "주관 (선택)" },
  sponsors: { label: "후원 (선택)" },
};

/** The contest, and a JUNIORTHON's applications and teams with it. */
async function readAikuthon(id: string): Promise<ActionResult<AikuthonForm>> {
  const result = await runOp<{ aikuthons: StoredAikuthon[] }>("aikuthons.list", { aikuthon: id });
  if (!result.ok) return result;
  const stored = result.data.aikuthons[0];
  if (stored.kind !== "juniorthon") return { ...result, data: aikuthonForm(stored) };
  const teams = await runOp<TeamsAnswer>("aikuthons.teams", { aikuthon: id });
  return teams.ok ? { ...teams, data: aikuthonForm(stored, teams.data) } : teams;
}

/**
 * An AIKUTHON as those who keep the page edit it, new or not: what it was, its
 * lists, who ran it, a JUNIORTHON's applicants and teams, and who won. Saves through
 * aikuthons.add or update, organizers_set, teams_set and awards_set, only what changed,
 * and deletes with aikuthons.remove.
 */
export function AikuthonEditor({
  event,
  onSaved,
  onClose,
}: {
  /** The one to change; null for a new one. */
  event: { id: string; name: string } | null;
  /** Reads the page again. */
  onSaved: () => void;
  onClose: () => void;
}) {
  const today = useToday();
  const { before, form, set, problem } = useEditForm<AikuthonForm>(
    event ? null : newAikuthon(today),
    () => readAikuthon(event!.id),
  );
  const { removal } = useOperations(onSaved);
  const saveInParts = useSaveInParts<{ aikuthon: { id: string } }, AikuthonForm>({
    id: event?.id ?? null,
    idOf: (added) => added.aikuthon.id,
    onSaved,
  });

  const save = async (): Promise<EditOutcome> => {
    if (!form || !before) return NOT_READ;
    return saveInParts({
      before,
      form,
      problem: () => aikuthonProblem(form),
      add: addAikuthon(form),
      added: addedAikuthon(before, form),
      steps: (id, saved) => [
        ...updateAikuthon(id, saved, form),
        ...revealAikuthon(id, saved, form),
        ...setAikuthonPeople(id, saved, form),
        ...teamSteps(id, saved.juniorthon, form.juniorthon),
      ],
    });
  };

  return (
    <EditorPeek
      title={`AIKUTHON ${event ? "수정" : "추가"}`}
      about={event?.name}
      width="max-w-[760px]"
      onSave={save}
      remove={
        event
          ? removal<{ removed: StoredAikuthon }>({
              question: `${event.name}${objectParticle(event.name)} 삭제하시겠습니까?`,
              step: { name: "aikuthons.remove", args: { aikuthon: event.id } },
              consequence: ({ removed }) => goesWithAikuthon(removed, before?.juniorthon ?? null),
            })
          : undefined
      }
      onClose={onClose}
    >
      <EditFields form={form} problem={problem}>
        {(now) => {
          const text = textFields(now, set);
          return (
            <>
              <FieldPair>
                <SelectField
                  label="종류"
                  value={now.kind}
                  onChange={(change) => set({ kind: change.target.value })}
                >
                  {Object.entries(AIKUTHON_KINDS).map(([kind, { label }]) => (
                    <option key={kind} value={kind}>
                      {label}
                    </option>
                  ))}
                </SelectField>
                {text("edition", now.kind === "edition" ? "회차" : "회차 (선택)", {
                  type: "number",
                  min: 1,
                })}
              </FieldPair>
              {text("name", "이름", {
                placeholder:
                  now.kind === "edition" ? `제${now.edition || "N"}회 AIKUTHON` : undefined,
              })}
              <FieldPair>
                {text("starts", "시작일", { type: "date" })}
                {now.monthOnly
                  ? null
                  : text("ends", "종료일 (선택)", { type: "date", min: now.starts })}
              </FieldPair>
              <CheckboxField
                label="날짜 미상 (월까지만 표시)"
                checked={now.monthOnly}
                onChange={(change) => set({ monthOnly: change.target.checked })}
              />
              {text("venue", "장소")}
              <FieldPair>
                <SelectField
                  label="형식"
                  value={now.format}
                  onChange={(change) => set({ format: change.target.value })}
                >
                  {Object.entries(AIKUTHON_FORMATS).map(([format, label]) => (
                    <option key={format} value={format}>
                      {label}
                    </option>
                  ))}
                </SelectField>
                <SelectField
                  label="진행"
                  value={now.mode}
                  onChange={(change) => set({ mode: change.target.value })}
                >
                  <option value="offline">오프라인</option>
                  <option value="online">온라인</option>
                </SelectField>
                <SelectField
                  label="무박"
                  value={now.overnight}
                  onChange={(change) => set({ overnight: change.target.value })}
                >
                  <option value="">미확인</option>
                  <option value="yes">무박 진행</option>
                  <option value="no">무박 아님</option>
                </SelectField>
                {text("platform", "플랫폼 (선택)", { placeholder: "예: Kaggle" })}
                {text("min", "팀 최소 인원 (선택)", { type: "number", min: 1 })}
                {text("max", "팀 최대 인원 (선택)", { type: "number", min: 1 })}
              </FieldPair>
              {text("task", "과제")}
              <TextAreaField
                label="과제 설명"
                value={now.description}
                className="!min-h-24"
                onChange={(change) => set({ description: change.target.value })}
              />
              <FieldPair stack>
                {text("metric", "평가", { placeholder: "예: Macro F1" })}
                {text("url", "대회 페이지 (선택)", { placeholder: "https://…" })}
              </FieldPair>
              <RevealField
                label="주제 공개 (과제·설명·평가·대회 페이지·분야 태그)"
                value={now.reveal}
                onChange={(reveal) => set({ reveal })}
              />
              {now.monthOnly ? null : <ScheduleFields now={now} text={text} />}
              {LIST_NAMES.map((name) => (
                <KeywordInput
                  key={name}
                  label={LISTS[name].label}
                  placeholder={LISTS[name].placeholder}
                  value={now.lists[name]}
                  limits={LIST_LIMITS}
                  onChange={(value) => set({ lists: { ...now.lists, [name]: value } })}
                />
              ))}
              <PeopleInput
                label="운영"
                guests
                value={now.organizers}
                onChange={(organizers) => set({ organizers })}
              />
              {event && now.juniorthon ? (
                <TeamsField
                  aikuthon={event.id}
                  draft={now.juniorthon}
                  size={teamSizePhrase(now)}
                  sizeSaved={before?.min === now.min && before.max === now.max}
                  onChange={(juniorthon) => set({ juniorthon })}
                />
              ) : null}
              <WinnersField awards={now.awards} onChange={(awards) => set({ awards })} />
            </>
          );
        }}
      </EditFields>
    </EditorPeek>
  );
}
