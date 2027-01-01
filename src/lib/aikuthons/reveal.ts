// When a contest's task, or a JUNIORTHON's teams, become public (aikuthons.task_reveal and
// teams_reveal, set with aikuthons.reveal). Whether they are at this moment the database
// says (public.aikuthon_revealed), never the page.

export const REVEALS = {
  contest_day: "대회 당일 공개",
  now: "즉시 공개",
  never: "비공개",
} as const;

export type Reveal = keyof typeof REVEALS;

export const toReveal = (value: string): Reveal =>
  Object.hasOwn(REVEALS, value) ? (value as Reveal) : "contest_day";

/** What a card says in place of a task that is not public. */
export const hiddenTask = (reveal: Reveal) =>
  reveal === "never"
    ? { task: "주제는 추후 공개됩니다.", fact: "추후 공개" }
    : { task: "주제는 대회 당일 공개됩니다.", fact: "당일 공개" };
