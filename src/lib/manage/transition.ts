import { z } from "zod";

import type { Step } from "@/lib/ops/steps";

/**
 * 기수 전환 as transition.get answers it: the checklist, each step judged from the record by
 * the database, and the plan the run carries out. Pure, safe to import anywhere.
 */

const day = z.string().nullable();
const step = z.object({
  code: z.string(),
  phase: z.enum(["prepare", "run", "day"]),
  label: z.string(),
  state: z.enum(["done", "todo", "waiting"]),
  detail: z.string(),
  /** When it comes by itself. */
  day,
});
const program = z.object({
  kind: z.string(),
  label: z.string(),
  /** The days planned, and those its weekdays would give. */
  dates: z.array(z.string()),
  draft: z.array(z.string()),
  /** How many the calendar has already. */
  registered: z.number(),
  carried_out: z.boolean(),
});
const candidate = z.object({
  id: z.string(),
  name: z.string(),
  stays: z.boolean(),
  /** What they are to be in the next generation: "9기 부회장". */
  position: z.string().nullable(),
});
const newMember = z.object({
  name: z.string(),
  department: z.string(),
  carried_out: z.boolean(),
});

const answer = z.object({
  generation_number: z.number(),
  season: z.string(),
  season_ends_on: z.string(),
  days: z.object({
    shared_rights_day: day,
    handover_day: day,
    season_start_day: day,
  }),
  steps: z.array(step),
  run: z.object({
    state: z.enum(["waiting", "ready", "started", "done"]),
    pending: z.array(z.string()),
    blocked_by: z.array(z.string()),
  }),
  active_ob: z.object({ candidates: z.array(candidate) }),
  new_members: z.array(newMember),
  sessions: z.array(program),
});
export type Transition = z.infer<typeof answer>;
export type TransitionStep = Transition["steps"][number];
export type PlannedProgram = Transition["sessions"][number];

/** Null while no round of recruiting names a generation to prepare. */
export const readTransition = (data: unknown): Transition | null => {
  const { generation_number: number } = z
    .object({ generation_number: z.number().nullable() })
    .parse(data);
  return number === null ? null : answer.parse(data);
};

/** The phases in order, as the page heads them. */
export const PHASES = [
  { phase: "prepare", title: "준비", about: "실행 전까지 언제든지 변경할 수 있습니다." },
  { phase: "run", title: "전환 실행", about: "준비한 내용을 순서대로 등록합니다." },
  { phase: "day", title: "자동 적용", about: "지정된 날짜에 자동으로 적용됩니다." },
] as const satisfies { phase: TransitionStep["phase"]; title: string; about: string }[];

export const stepsOf = ({ steps }: Transition, phase: TransitionStep["phase"]) =>
  steps.filter((one) => one.phase === phase);

/** What has to be typed before the run starts. */
export const runPhrase = ({ generation_number: number }: Transition) => `${number}기 전환`;
/** As typed: spaces at the ends and between do not matter. */
export const phraseMatches = (typed: string, phrase: string) =>
  typed.replace(/\s/g, "") === phrase.replace(/\s/g, "");

/** The whole of it in a line: how far it is, what is still to be done, and the next day to come. */
export function standingOf({ generation_number: number, steps, days }: Transition) {
  const done = steps.filter(({ state }) => state === "done").length;
  const next = steps.find(({ state, day }) => state === "waiting" && day);
  return {
    state:
      done === steps.length
        ? `${number}기 전환 완료`
        : `${number}기 전환 ${steps.length}단계 중 ${done}단계 완료`,
    /** The preparations; the run has all of them done first. */
    open: steps
      .filter(({ phase, state }) => phase === "prepare" && state === "todo")
      .map(({ label }) => label),
    next: next?.day ? { label: next.label, day: next.day } : null,
    /** No day for the rights to pass. */
    undated: !days.handover_day,
  };
}

// ---------------------------------------------------------------------------
// The list of new members as text, a person a line: "홍길동, 컴퓨터학과"
// ---------------------------------------------------------------------------

export const newMembersText = (rows: Transition["new_members"]) =>
  rows.map(({ name, department }) => [name, department].filter(Boolean).join(", ")).join("\n");

/** A line copied from a spreadsheet has a tab where a typed one has a comma. */
export const readNewMembers = (text: string) =>
  text
    .split("\n")
    .map((line) => {
      const [name = "", ...rest] = line.split(/[,\t]/).map((part) => part.trim());
      return { name, department: rest.filter(Boolean).join(", ") };
    })
    .filter(({ name, department }) => name || department);

// ---------------------------------------------------------------------------
// The days of the season's sessions
// ---------------------------------------------------------------------------

/** What an editor opens with: the days planned, else the draft. */
export const openingDates = ({ dates, draft }: PlannedProgram) => (dates.length ? dates : draft);

/** Every day that can be pressed: the draft's, the plan's and those added, in order. */
export const offeredDates = ({ dates, draft }: PlannedProgram, chosen: readonly string[]) =>
  [...new Set([...draft, ...dates, ...chosen])].sort();

/** Saving the days: one step for each program whose plan changes. */
export const sessionSteps = (
  programs: readonly PlannedProgram[],
  chosen: Record<string, readonly string[]>,
): Step[] =>
  programs
    .filter(({ kind, dates }) => {
      const now = [...(chosen[kind] ?? dates)].sort();
      return now.join() !== [...dates].sort().join();
    })
    .map(({ kind }) => ({
      name: "transition.sessions_set",
      args: { kind, dates: [...chosen[kind]].sort() },
    }));
