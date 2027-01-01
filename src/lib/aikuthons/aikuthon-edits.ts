import { peopleArgs, type Person, samePeople, storedPerson } from "@/lib/members/people";
import { changedArgs, changeSteps, filledArgs } from "@/lib/ops/args";
import type { Step } from "@/lib/ops/steps";
import { type Rank, RANKS } from "@/lib/ranks";
import { draftKeywords, keywordDraft, type KeywordDraft } from "@/lib/ui/keywords";

import { type AwardsDraft, awardSteps } from "./award-edits";
import {
  type JuniorthonDraft,
  juniorthonDraft,
  type TeamsAnswer,
  teamsProblem,
} from "./juniorthon";

// An AIKUTHON as its editor's form (AikuthonEditor): made from what aikuthons.list
// answers, checked, and turned into the operations that save it.

export const LIST_LIMITS = { max: 20, length: 80 };

/** The lists of an AIKUTHON, by the argument each is. */
export const LIST_NAMES = ["tags", "tracks", "co_hosts", "supervisors", "sponsors"] as const;
export type ListName = (typeof LIST_NAMES)[number];

export type AikuthonForm = {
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
  /** Whether the task (title, description, metric, competition page, tags) is shown to everyone. */
  revealed: boolean;
  /** The schedule around the day, by which the contest is announced (each may stay empty). */
  applyOpens: string;
  applyCloses: string;
  applyUrl: string;
  announcedFrom: string;
  announcedUntil: string;
  lists: Record<ListName, KeywordDraft>;
  organizers: Person[];
  awards: AwardsDraft;
  /** A JUNIORTHON's applications and teams; null for any other, and for one not saved yet. */
  juniorthon: JuniorthonDraft | null;
};

type Named = { name: string; member_id: string | null };

/** An AIKUTHON as the operations answer with it. */
export type StoredAikuthon = {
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
  task_revealed: boolean;
  announced_from: string | null;
  apply_opens_on: string | null;
  apply_closes_on: string | null;
  apply_url: string | null;
  announced_until: string | null;
  organizers: Named[];
  awards: { rank: Rank; prize: string; team_name: string; members: Named[] }[];
} & Record<ListName, string[]>;

const eachList = <T>(of: (name: ListName) => T) =>
  Object.fromEntries(LIST_NAMES.map((name) => [name, of(name)])) as Record<ListName, T>;

export const newAikuthon = (today: string): AikuthonForm => ({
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
  revealed: false,
  applyOpens: "",
  applyCloses: "",
  applyUrl: "",
  announcedFrom: "",
  announcedUntil: "",
  lists: eachList(() => keywordDraft([])),
  organizers: [],
  awards: { teams: [], prizes: { 1: "", 2: "", 3: "" } },
  juniorthon: null,
});

const count = (value: number | null) => (value === null ? "" : String(value));

/** The form of a stored one; a JUNIORTHON's with what aikuthons.teams answered of it. */
export const aikuthonForm = (
  stored: StoredAikuthon,
  teams: TeamsAnswer | null = null,
): AikuthonForm => ({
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
  revealed: stored.task_revealed,
  applyOpens: stored.apply_opens_on ?? "",
  applyCloses: stored.apply_closes_on ?? "",
  applyUrl: stored.apply_url ?? "",
  announcedFrom: stored.announced_from ?? "",
  announcedUntil: stored.announced_until ?? "",
  lists: eachList((name) => keywordDraft(stored[name])),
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
  juniorthon: teams ? juniorthonDraft(teams) : null,
});

/** The fields that are one argument each. */
const fieldsOf = (form: AikuthonForm) => ({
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
  // A contest known only by its month has no schedule.
  apply_opens_on: form.monthOnly ? "" : form.applyOpens,
  apply_closes_on: form.monthOnly ? "" : form.applyCloses,
  apply_url: form.monthOnly ? "" : form.applyUrl.trim(),
  announced_from: form.monthOnly ? "" : form.announcedFrom,
  announced_until: form.monthOnly ? "" : form.announcedUntil,
  ...eachList((name) => draftKeywords(form.lists[name], LIST_LIMITS)),
});

/** Why a form cannot be saved yet, or null. */
export function aikuthonProblem(form: AikuthonForm): string | null {
  if (form.kind === "edition" && !form.edition) return "회차를 입력해 주세요.";
  if (form.kind !== "edition" && !form.name.trim()) return "이름을 입력해 주세요.";
  if (!form.starts) return "시작일을 선택해 주세요.";
  if (!form.monthOnly && !form.applyOpens !== !form.applyCloses)
    return "참가 신청 시작일과 마감일을 함께 선택해 주세요.";
  if (!form.monthOnly && form.applyUrl.trim() && !form.applyOpens)
    return "참가 신청 링크는 신청 기간과 함께 입력해 주세요.";
  const empty = form.awards.teams.find((team) => !team.people.length);
  if (empty) return `${empty.rank}등 ${empty.name || "팀"}의 팀원을 입력해 주세요.`;
  return teamsProblem(form.juniorthon);
}

export const addAikuthon = (form: AikuthonForm): Step => ({
  name: "aikuthons.add",
  args: filledArgs(fieldsOf(form)),
});

/**
 * What of a form aikuthons.add keeps: all but whether its task is revealed, who ran it and
 * who won, as `before` has them.
 */
export const addedAikuthon = (before: AikuthonForm, form: AikuthonForm): AikuthonForm => ({
  ...form,
  // A new one starts hidden (unless dated in the past, which the database reveals itself).
  revealed: before.revealed,
  organizers: before.organizers,
  awards: before.awards,
  juniorthon: before.juniorthon,
});

export const updateAikuthon = (id: string, before: AikuthonForm, form: AikuthonForm): Step[] =>
  changeSteps("aikuthons.update", { aikuthon: id }, changedArgs(fieldsOf(before), fieldsOf(form)));

/** Its task revealed, or hidden again, when the box was changed. */
export const revealAikuthon = (id: string, before: AikuthonForm, form: AikuthonForm): Step[] =>
  form.revealed === before.revealed
    ? []
    : [
        {
          name: "aikuthons.reveal",
          args: form.revealed ? { aikuthon: id } : { aikuthon: id, hide: true },
        },
      ];

/** Who ran it and who won, which are kept under its id. */
export const setAikuthonPeople = (id: string, before: AikuthonForm, form: AikuthonForm): Step[] => [
  ...(samePeople(form.organizers, before.organizers)
    ? []
    : [
        {
          name: "aikuthons.organizers_set" as const,
          args: { aikuthon: id, ...peopleArgs(form.organizers, "members") },
        },
      ]),
  ...awardSteps(before.awards, form.awards).map((args) => ({
    name: "aikuthons.awards_set" as const,
    args: { aikuthon: id, ...args },
  })),
];

/** What a deleted AIKUTHON takes with it, in a sentence. */
export function goesWithAikuthon(
  { awards, organizers }: StoredAikuthon,
  juniorthon: JuniorthonDraft | null = null,
): string {
  const entries = [
    juniorthon?.applications.length ? `참가 신청 ${juniorthon.applications.length}건` : null,
    juniorthon?.teams.length ? `팀 ${juniorthon.teams.length}개` : null,
  ].filter(Boolean);
  const alsoEntries = entries.length ? ` ${entries.join("과 ")}도 함께 삭제됩니다.` : "";
  const records = [
    awards.length ? `수상 ${awards.length}팀` : null,
    organizers.length ? `운영진 ${organizers.length}명` : null,
  ].filter(Boolean);
  const said = records.length
    ? `${records.join(", ")}의 기록도 함께 삭제되고, 학회원 프로필에서도 삭제됩니다.`
    : "수상팀과 운영진 기록이 없는 대회입니다.";
  return said + alsoEntries;
}
