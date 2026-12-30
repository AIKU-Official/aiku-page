"use client";

import { useState } from "react";

import {
  Checkbox,
  controlClassName,
  SelectField,
  TextAreaField,
  TextField,
} from "@/components/admin/ui";
import { EditFields, FieldPair } from "@/components/edit/EditFields";
import { EditorPeek, type EditOutcome } from "@/components/edit/EditorPeek";
import { PeopleInput } from "@/components/edit/PeopleInput";
import { changedArgs, filledArgs, NOT_READ, useEditForm } from "@/components/edit/use-edit-form";
import { Button } from "@/components/ui/Button";
import { CloseIcon } from "@/components/ui/icons";
import { KeywordInput } from "@/components/ui/KeywordInput";
import { RankPill, RANKS, type Rank } from "@/components/ui/ranks";
import { awardSteps, type AwardsDraft, type AwardTeam } from "@/lib/aikuthons/award-edits";
import { peopleArgs, samePeople, storedPerson, type Person } from "@/lib/members/people";
import { runOp } from "@/lib/ops/client";
import { useToday } from "@/lib/studio/use-today";
import { objectParticle } from "@/lib/ui/korean";
import { draftKeywords, keywordDraft, type KeywordDraft } from "@/lib/ui/keywords";

const LIMITS = { max: 20, length: 80 };

/** The lists of an AIKUTHON, by the argument each is. */
const LISTS = {
  tags: { label: "분야 태그", placeholder: "예: CV, Image Classification" },
  tracks: { label: "트랙 (선택)", placeholder: undefined },
  co_hosts: { label: "공동 주최 (선택)", placeholder: "예: YBIGTA" },
  supervisors: { label: "주관 (선택)", placeholder: undefined },
  sponsors: { label: "후원 (선택)", placeholder: undefined },
} as const;
type ListName = keyof typeof LISTS;
const LIST_NAMES = Object.keys(LISTS) as ListName[];

type Form = {
  kind: string;
  edition: string;
  format: string;
  name: string;
  starts: string;
  /** Only the month is known. */
  monthOnly: boolean;
  ends: string;
  venue: string;
  mode: string;
  /** "yes", "no", or "" when not known. */
  overnight: string;
  min: string;
  max: string;
  platform: string;
  task: string;
  description: string;
  metric: string;
  url: string;
  lists: Record<ListName, KeywordDraft>;
  organizers: Person[];
  awards: AwardsDraft;
};

type Named = { name: string; member_id: string | null };
type StoredAikuthon = {
  id: string;
  kind: string;
  edition: number | null;
  format: string;
  name: string;
  starts_on: string;
  date_precision: string;
  ends_on: string | null;
  venue: string;
  mode: string;
  overnight: boolean | null;
  team_size_min: number | null;
  team_size_max: number | null;
  platform: string;
  task_title: string;
  task_description: string;
  metric: string;
  competition_url: string | null;
  organizers: Named[];
  awards: { rank: Rank; prize: string; team_name: string; members: Named[] }[];
} & Record<ListName, string[]>;

const count = (value: number | null) => (value === null ? "" : String(value));

const toForm = (stored: StoredAikuthon): Form => ({
  kind: stored.kind,
  edition: count(stored.edition),
  format: stored.format,
  name: stored.name,
  starts: stored.starts_on,
  monthOnly: stored.date_precision === "month",
  ends: stored.ends_on ?? "",
  venue: stored.venue,
  mode: stored.mode,
  overnight: stored.overnight === null ? "" : stored.overnight ? "yes" : "no",
  min: count(stored.team_size_min),
  max: count(stored.team_size_max),
  platform: stored.platform,
  task: stored.task_title,
  description: stored.task_description,
  metric: stored.metric,
  url: stored.competition_url ?? "",
  lists: Object.fromEntries(
    LIST_NAMES.map((name) => [name, keywordDraft(stored[name])]),
  ) as Form["lists"],
  organizers: stored.organizers.map(storedPerson),
  awards: {
    teams: stored.awards.map((award, i) => ({
      key: `stored ${i}`,
      stored: { rank: award.rank, name: award.team_name },
      rank: award.rank,
      name: award.team_name,
      people: award.members.map(storedPerson),
    })),
    prizes: Object.fromEntries(
      RANKS.map((rank) => [rank, stored.awards.find((award) => award.rank === rank)?.prize ?? ""]),
    ) as AwardsDraft["prizes"],
  },
});

const fieldsOf = (form: Form) => ({
  kind: form.kind,
  edition: form.edition ? Number(form.edition) : null,
  format: form.format,
  name: form.name.trim(),
  // A month alone is kept as its first day.
  starts_on: form.monthOnly && form.starts ? `${form.starts.slice(0, 7)}-01` : form.starts,
  date_precision: form.monthOnly ? "month" : "day",
  ends_on: form.monthOnly ? "" : form.ends,
  venue: form.venue.trim(),
  mode: form.mode,
  overnight: form.overnight ? form.overnight === "yes" : null,
  team_size_min: form.min ? Number(form.min) : null,
  team_size_max: form.max ? Number(form.max) : null,
  platform: form.platform.trim(),
  task_title: form.task.trim(),
  task_description: form.description.trim(),
  metric: form.metric.trim(),
  competition_url: form.url.trim(),
  ...Object.fromEntries(LIST_NAMES.map((name) => [name, draftKeywords(form.lists[name], LIMITS)])),
});

/** What a deleted AIKUTHON takes with it, in a sentence. */
function goesWith({ awards, organizers }: StoredAikuthon) {
  const records = [
    awards.length ? `수상 ${awards.length}팀` : null,
    organizers.length ? `운영진 ${organizers.length}명` : null,
  ].filter(Boolean);
  return records.length
    ? `${records.join(", ")}의 기록도 함께 삭제되고, 회원 프로필에서도 삭제됩니다.`
    : "수상팀과 운영진 기록이 없는 대회입니다.";
}

const noKeywords = keywordDraft([]);

/**
 * An AIKUTHON as those who keep the page edit it, new or not: what it was, its
 * lists, who ran it and who won. Saves through aikuthons.add or update,
 * organizers_set and awards_set, only what changed, and deletes with
 * aikuthons.remove.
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
  // Once made, a new one is only added to: saving again after a refused prize goes on from there.
  const [made, setMade] = useState<string | null>(null);
  const { before, form, set, problem } = useEditForm<Form>(
    event
      ? null
      : {
          kind: "edition",
          edition: "",
          format: "datathon",
          name: "",
          starts: today,
          monthOnly: false,
          ends: "",
          venue: "",
          mode: "offline",
          overnight: "",
          min: "",
          max: "",
          platform: "",
          task: "",
          description: "",
          metric: "",
          url: "",
          lists: {
            tags: noKeywords,
            tracks: noKeywords,
            co_hosts: noKeywords,
            supervisors: noKeywords,
            sponsors: noKeywords,
          },
          organizers: [],
          awards: { teams: [], prizes: { 1: "", 2: "", 3: "" } },
        },
    async () => {
      const result = await runOp<{ aikuthons: StoredAikuthon[] }>("aikuthons.list", {
        aikuthon: event!.id,
      });
      return result.ok ? { ...result, data: toForm(result.data.aikuthons[0]) } : result;
    },
  );
  // The calls for the winners that already went through, so a second try goes on after them.
  const [done, setDone] = useState<string[]>([]);

  const save = async (): Promise<EditOutcome> => {
    if (!form || !before) return NOT_READ;
    if (form.kind === "edition" ? !form.edition : !form.name.trim())
      return form.kind === "edition" ? "회차를 입력해 주세요." : "이름을 입력해 주세요.";
    if (!form.starts) return "시작일을 선택해 주세요.";
    const empty = form.awards.teams.find((team) => !team.people.length);
    if (empty) return `${empty.rank}등 ${empty.name || "팀"}의 팀원을 입력해 주세요.`;

    let id = event?.id ?? made;
    if (!id) {
      const result = await runOp<{ aikuthon: { id: string } }>(
        "aikuthons.add",
        filledArgs(fieldsOf(form)),
      );
      if (!result.ok) return result.message;
      id = result.data.aikuthon.id;
      setMade(id);
    } else if (event) {
      const args = changedArgs(fieldsOf(before), fieldsOf(form));
      if (Object.keys(args).length) {
        const result = await runOp("aikuthons.update", { aikuthon: id, ...args });
        if (!result.ok) return result.message;
      }
    }
    if (!samePeople(form.organizers, before.organizers)) {
      const result = await runOp("aikuthons.organizers_set", {
        aikuthon: id,
        ...peopleArgs(form.organizers, "members"),
      });
      if (!result.ok) return result.message;
    }
    for (const step of awardSteps(before.awards, form.awards)) {
      const mark = JSON.stringify(step);
      if (done.includes(mark)) continue;
      const result = await runOp("aikuthons.awards_set", { aikuthon: id, ...step });
      if (!result.ok) {
        onSaved();
        return result.message;
      }
      setDone((marks) => [...marks, mark]);
    }
    onSaved();
    return null;
  };

  const text = (
    key: Exclude<keyof Form, "lists" | "organizers" | "awards" | "monthOnly">,
    label: string,
    more: { placeholder?: string; type?: string; min?: number | string } = {},
  ) => (
    <TextField
      label={label}
      value={form?.[key] ?? ""}
      {...more}
      onChange={(change) => set({ [key]: change.target.value })}
    />
  );

  return (
    <EditorPeek
      title={`AIKUTHON ${event ? "수정" : "추가"}`}
      about={event?.name}
      width="max-w-[760px]"
      onSave={save}
      remove={
        event
          ? {
              question: `${event.name}${objectParticle(event.name)} 삭제하시겠습니까?`,
              consequence: async () => {
                const plan = await runOp<{ removed: StoredAikuthon }>("aikuthons.remove", {
                  aikuthon: event.id,
                  dry_run: true,
                });
                return plan.ok ? { text: goesWith(plan.data.removed) } : { refused: plan.message };
              },
              run: async () => {
                const result = await runOp("aikuthons.remove", { aikuthon: event.id });
                if (!result.ok) return result.message;
                onSaved();
                return null;
              },
            }
          : undefined
      }
      onClose={onClose}
    >
      <EditFields form={form} problem={problem}>
        {(now) => (
          <>
            <FieldPair>
              <SelectField
                label="종류"
                value={now.kind}
                onChange={(change) => set({ kind: change.target.value })}
              >
                <option value="edition">AIKUTHON</option>
                <option value="juniorthon">JUNIORTHON</option>
                <option value="joint">협업 대회</option>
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
            <label className="flex cursor-pointer items-center gap-2.5 text-small text-body">
              <Checkbox
                checked={now.monthOnly}
                onChange={(change) => set({ monthOnly: change.target.checked })}
              />
              날짜 미상 (월까지만 표시)
            </label>
            {text("venue", "장소")}
            <FieldPair>
              <SelectField
                label="형식"
                value={now.format}
                onChange={(change) => set({ format: change.target.value })}
              >
                <option value="datathon">데이터톤</option>
                <option value="hackathon">해커톤</option>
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
            {LIST_NAMES.map((name) => (
              <KeywordInput
                key={name}
                label={LISTS[name].label}
                placeholder={LISTS[name].placeholder}
                value={now.lists[name]}
                limits={LIMITS}
                onChange={(value) => set({ lists: { ...now.lists, [name]: value } })}
              />
            ))}
            <PeopleInput
              label="운영"
              guests
              value={now.organizers}
              onChange={(organizers) => set({ organizers })}
            />
            <Winners awards={now.awards} onChange={(awards) => set({ awards })} />
          </>
        )}
      </EditFields>
    </EditorPeek>
  );
}

/** The winners by rank: what the prize is called, and each team that took it. */
function Winners({
  awards,
  onChange,
}: {
  awards: AwardsDraft;
  onChange: (awards: AwardsDraft) => void;
}) {
  const change = (key: string, next: Partial<AwardTeam>) =>
    onChange({
      ...awards,
      teams: awards.teams.map((team) => (team.key === key ? { ...team, ...next } : team)),
    });
  const add = (rank: Rank) =>
    onChange({
      ...awards,
      teams: [
        ...awards.teams,
        { key: crypto.randomUUID(), stored: null, rank, name: "", people: [] },
      ],
    });
  return (
    <div className="grid gap-4 border-t border-soft-line pt-5">
      {RANKS.map((rank) => {
        const teams = awards.teams.filter((team) => team.rank === rank);
        return (
          <section key={rank} aria-label={`${rank}등`} className="grid gap-2">
            <div className="flex min-h-10 items-center gap-3">
              <RankPill rank={rank} />
              {teams.length ? (
                <input
                  aria-label={`${rank}등 상 이름`}
                  value={awards.prizes[rank]}
                  placeholder="상 이름 (선택)"
                  onChange={(event) =>
                    onChange({
                      ...awards,
                      prizes: { ...awards.prizes, [rank]: event.target.value },
                    })
                  }
                  className={`${controlClassName} !w-44`}
                />
              ) : null}
              <Button
                type="button"
                variant="secondary"
                size="sm"
                fullWidthOnMobile={false}
                className="ml-auto"
                onClick={() => add(rank)}
              >
                팀 추가
              </Button>
            </div>
            {teams.map((team) => (
              <div key={team.key} className="flex items-start gap-2 max-sm:flex-wrap">
                <input
                  aria-label={`${rank}등 팀 이름`}
                  value={team.name}
                  placeholder="팀 이름"
                  onChange={(event) => change(team.key, { name: event.target.value })}
                  className={`${controlClassName} !w-44 shrink-0 max-sm:!w-auto max-sm:flex-1`}
                />
                <div className="min-w-0 flex-1 max-sm:order-1 max-sm:basis-full">
                  <PeopleInput
                    label={`${rank}등 ${team.name || "팀"} 팀원`}
                    hideLabel
                    guests
                    placeholder="팀원"
                    value={team.people}
                    onChange={(people) => change(team.key, { people })}
                  />
                </div>
                <button
                  type="button"
                  aria-label={`${rank}등 ${team.name || "팀"} 제외`}
                  title="제외"
                  onClick={() =>
                    onChange({
                      ...awards,
                      teams: awards.teams.filter((other) => other.key !== team.key),
                    })
                  }
                  className="mt-1.5 inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted hover:bg-ink/6 hover:text-ink"
                >
                  <CloseIcon className="size-4" />
                </button>
              </div>
            ))}
          </section>
        );
      })}
    </div>
  );
}
