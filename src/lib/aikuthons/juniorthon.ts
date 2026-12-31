import { type Person, storedPerson } from "@/lib/members/people";
import type { Step } from "@/lib/ops/steps";
import { objectParticle, subjectParticle } from "@/lib/ui/korean";

// A JUNIORTHON's applications and teams: the four questions a 주니어 answers on the site
// (aikuthons.apply), and the teams those who keep the page make of them in its editor
// (aikuthons.teams_set, revealed with aikuthons.reveal). The answers are stored as the
// operations take them; these are their words.

export const APPLICATION_QUESTIONS = {
  school_year: {
    label: "학년",
    choices: [
      ["1", "1학년"],
      ["2", "2학년"],
      ["3", "3학년"],
      ["4", "4학년 이상"],
    ],
  },
  major: {
    label: "전공",
    choices: [
      ["ai", "AI·컴퓨터 관련"],
      ["other", "그 외"],
    ],
  },
  study: {
    label: "딥러닝 공부",
    choices: [
      ["none", "처음"],
      ["course", "수업·강의"],
      ["project", "프로젝트 경험"],
    ],
  },
  contests: {
    label: "데이터톤·Kaggle 참가",
    choices: [
      ["none", "없음"],
      ["one", "1회"],
      ["many", "2회 이상"],
    ],
  },
} as const satisfies Record<
  string,
  { label: string; choices: readonly (readonly [string, string])[] }
>;

export type QuestionName = keyof typeof APPLICATION_QUESTIONS;
export const QUESTION_NAMES = Object.keys(APPLICATION_QUESTIONS) as QuestionName[];

/** The answers as the form holds them: a choice's value, "" while none is chosen. */
export type Answers = Record<QuestionName, string>;

/** One application as the operations answer with it. */
export type StoredApplication = {
  member_id: string;
  name: string;
  generation: number | null;
  school_year: number;
  major: string;
  study: string;
  contests: string;
  /** From 0 to 10, by which the draft shares skill out (public.juniorthon_skill). */
  skill: number | string;
  applied_at: string;
};

export type StoredTeam = { number: number; members: { name: string; member_id: string }[] };

/**
 * What aikuthons.teams answers: for those who keep the page every application and how
 * many; for any other member their own (`mine`); the teams for both once revealed, and
 * for the first before.
 */
export type TeamsAnswer = {
  aikuthon: { id: string; name: string };
  count?: number;
  applications?: StoredApplication[];
  mine?: StoredApplication | null;
  teams: StoredTeam[];
  teams_revealed: boolean;
};

/** The member's own application in such an answer, whichever kind it is. */
export const ownApplication = (answer: TeamsAnswer, memberId: string) =>
  answer.mine !== undefined
    ? answer.mine
    : (answer.applications?.find((one) => one.member_id === memberId) ?? null);

export const NO_ANSWERS: Answers = { school_year: "", major: "", study: "", contests: "" };

export const answersOf = (application: StoredApplication | null): Answers =>
  application
    ? {
        school_year: String(application.school_year),
        major: application.major,
        study: application.study,
        contests: application.contests,
      }
    : NO_ANSWERS;

/** The words of an answer ("2학년"); the value itself for one these do not know. */
export function answerLabel(question: QuestionName, value: string | number): string {
  const choices: readonly (readonly [string, string])[] = APPLICATION_QUESTIONS[question].choices;
  return choices.find(([choice]) => choice === String(value))?.[1] ?? String(value);
}

/** The first question left unanswered, said as a request. */
export function applicationProblem(answers: Answers): string | null {
  const missing = QUESTION_NAMES.find((question) => !answers[question]);
  if (!missing) return null;
  const { label } = APPLICATION_QUESTIONS[missing];
  return `${label}${objectParticle(label)} 선택해 주세요.`;
}

export const applyStep = (aikuthon: string, answers: Answers): Step => ({
  name: "aikuthons.apply",
  args: {
    aikuthon,
    school_year: Number(answers.school_year),
    major: answers.major,
    study: answers.study,
    contests: answers.contests,
  },
});

export const withdrawStep = (aikuthon: string): Step => ({
  name: "aikuthons.apply",
  args: { aikuthon, withdraw: true },
});

// ---------------------------------------------------------------------------
// Teams, in the contest's editor.

/** A team as the editor holds it: its members, and a key that stays while teams move. */
export type TeamDraft = { key: string; people: Person[] };

export type JuniorthonDraft = {
  /** Read only: who applied, the strongest first. */
  applications: StoredApplication[];
  teams: TeamDraft[];
  /** Whether everyone sees the teams. */
  revealed: boolean;
};

export const teamDrafts = (teams: readonly StoredTeam[]): TeamDraft[] =>
  teams.map((team) => ({
    key: `team-${team.number}`,
    people: team.members.map(storedPerson),
  }));

export const juniorthonDraft = (answer: TeamsAnswer): JuniorthonDraft => ({
  applications: answer.applications ?? [],
  teams: teamDrafts(answer.teams),
  revealed: answer.teams_revealed,
});

/** The teams as aikuthons.teams_set takes them, the empty ones left out. */
const teamRefs = (teams: readonly TeamDraft[]) =>
  teams
    .filter((team) => team.people.length > 0)
    .map((team) => team.people.map((person) => person.ref));

/** Applicants who are on no team. */
export function unplaced(draft: JuniorthonDraft): StoredApplication[] {
  const placed = new Set(draft.teams.flatMap((team) => team.people.map((person) => person.ref)));
  return draft.applications.filter((application) => !placed.has(application.member_id));
}

/** What keeps the teams from being saved: someone on two of them, or revealing none. */
export function teamsProblem(draft: JuniorthonDraft | null): string | null {
  if (!draft) return null;
  const seen = new Set<string>();
  for (const person of draft.teams.flatMap((team) => team.people)) {
    if (seen.has(person.ref))
      return `${person.name}${subjectParticle(person.name)} 두 팀 이상에 들어 있습니다.`;
    seen.add(person.ref);
  }
  if (draft.revealed && teamRefs(draft.teams).length === 0) {
    return "공개할 팀이 없습니다. 팀을 구성한 후 공개해 주세요.";
  }
  return null;
}

/**
 * The teams, when they changed, then whether they are revealed: in that order, since only
 * teams that are kept can be revealed.
 */
export function teamSteps(
  aikuthon: string,
  before: JuniorthonDraft | null,
  form: JuniorthonDraft | null,
): Step[] {
  if (!form || !before) return [];
  const now = teamRefs(form.teams);
  const then = teamRefs(before.teams);
  const same = JSON.stringify(now) === JSON.stringify(then);
  return [
    ...(same ? [] : [{ name: "aikuthons.teams_set" as const, args: { aikuthon, teams: now } }]),
    ...(form.revealed === before.revealed
      ? []
      : [
          {
            name: "aikuthons.reveal" as const,
            args: form.revealed
              ? { aikuthon, part: "teams" }
              : { aikuthon, part: "teams", hide: true },
          },
        ]),
  ];
}

/** The draft the applications make, as aikuthons.teams_set's dry run answers it. */
export const draftStep = (aikuthon: string): Step => ({
  name: "aikuthons.teams_set",
  args: { aikuthon, draft: true, dry_run: true },
});
