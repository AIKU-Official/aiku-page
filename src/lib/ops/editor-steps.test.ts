import { catalog } from "@aiku/core";
import { describe, expect, it } from "vitest";

import {
  addAikuthon,
  type AikuthonForm,
  newAikuthon,
  setAikuthonPeople,
  updateAikuthon,
} from "@/lib/aikuthons/aikuthon-edits";
import { type Marks, STATUSES, takeArgs } from "@/lib/attendance/sheet";
import { type MemberForm, memberSteps } from "@/lib/manage/member-edits";
import { type OrgForm, orgChanges } from "@/lib/manage/org-edits";
import type { Person } from "@/lib/members/people";
import { POSITION_TITLES } from "@/lib/members/positions";
import { addNews, newNews, type NewsForm, updateNews } from "@/lib/news/news-edits";
import {
  addProject,
  newProject,
  type ProjectForm,
  removeProjectFiles,
  updateProject,
} from "@/lib/projects/project-edits";
import { roundForm, type RoundForm, roundSteps } from "@/lib/recruitment/round-edits";
import type { EditableSession } from "@/lib/studio/session-edits";
import {
  addPresentedSession,
  addSessions,
  changeSession,
  presenterRows,
  type SessionForm,
  sessionForm,
} from "@/lib/studio/session-form";
import { addTalk, newTalk, type TalkForm, updateTalk } from "@/lib/studio/talk-edits";
import { keywordDraft } from "@/lib/ui/keywords";

import type { Step } from "./steps";

/**
 * What an editor sends is an operation's own arguments: an operation refuses one it does not
 * have, and a form's way of emptying a field has to be one that it reads. Each editor is
 * filled in whole, emptied, and filled in again.
 */
const refused = (steps: readonly Step[]) =>
  steps.flatMap(({ name, args }) => {
    const answer = catalog.find((op) => op.name === name)!.input.safeParse(args);
    return answer.success
      ? []
      : answer.error.issues.map((issue) => `${name} ${issue.path.join(".")}: ${issue.message}`);
  });

const ID = "00000000-0000-4000-8000-000000000001";
const OTHER = "00000000-0000-4000-8000-000000000002";
const member: Person = { ref: ID, name: "홍길동", guest: false };
const guest: Person = { ref: "김철수", name: "김철수", guest: true };

/** Every step from one form to the other and back. */
const bothWays = <Form>(empty: Form, full: Form, change: (a: Form, b: Form) => Step[]) => [
  ...change(empty, full),
  ...change(full, empty),
];

const news = (paper: boolean): NewsForm => ({
  ...newNews(paper, "2027-01-02"),
  title: "제목",
  venue: "CVPR 2026",
  people: [member],
  positions: { [ID]: "1*" },
  count: "5",
  summary: "요약",
  link: "https://example.com",
  linkLabel: "기사",
  arxiv: "https://arxiv.org/abs/2601.00001",
  huggingface: "https://huggingface.co/a/b",
  github: "https://github.com/a/b",
  project: "https://example.com/project",
});

const project: ProjectForm = {
  ...newProject("26-겨울"),
  title: "프로젝트",
  oneLine: "한 줄 소개",
  markdown: "# 내용",
  github: "https://github.com/a/b",
  rank: "1",
  leads: [member],
  others: [guest],
  tags: keywordDraft(["NLP"]),
};

const aikuthon: AikuthonForm = {
  ...newAikuthon("2027-01-02"),
  edition: "9",
  name: "대회",
  ends: "2027-01-03",
  venue: "장소",
  overnight: "yes",
  min: "3",
  max: "5",
  platform: "Kaggle",
  task: "과제",
  description: "설명",
  metric: "F1",
  url: "https://example.com",
  lists: {
    tags: keywordDraft(["NLP"]),
    tracks: keywordDraft(["A"]),
    co_hosts: keywordDraft(["B"]),
    supervisors: keywordDraft(["C"]),
    sponsors: keywordDraft(["D"]),
  },
  organizers: [member],
  awards: {
    teams: [
      { key: "1", stored: { rank: 1, name: "팀" }, rank: 1, name: "팀", people: [member, guest] },
    ],
    prizes: { 1: "30만 원", 2: "", 3: "" },
  },
};

const talk: TalkForm = {
  ...newTalk({ number: 3, tracks: [] }, null),
  people: [member, guest],
  title: "발표",
  keywords: keywordDraft(["LLM"]),
  track: "A",
};

const session: EditableSession = {
  id: ID,
  kind: "seminar",
  title: "3회",
  number: 3,
  date: "2027-01-07",
  until: null,
  note: null,
  season: "27-겨울",
};
const event: EditableSession = { ...session, kind: "ot", title: "OT", number: null };
const noted = (of: EditableSession): SessionForm => ({
  ...sessionForm(of, {}),
  number: "4",
  title: "MT",
  kind: of.number === null ? "mt" : of.kind,
  date: "2027-01-14",
  until: of.number === null ? "2027-01-15" : "",
  note: "뒤풀이",
});

const person: MemberForm = {
  name: "홍길동",
  generation: "8",
  department: "컴퓨터학과",
  grade: "junior",
  pinned: false,
  positions: [{ title: "", together: false }],
};
const officer: MemberForm = {
  name: "김철수",
  generation: "7",
  department: "",
  grade: "senior",
  pinned: true,
  positions: POSITION_TITLES.map((title) => ({ title, together: true })),
};

const org = (people: Person[]) =>
  Object.fromEntries(POSITION_TITLES.map((title) => [title, people])) as OrgForm;

const round: RoundForm = {
  generation: "10",
  recruiting_start_day: "2027-06-01",
  recruiting_close_day: "2027-06-10",
  recruiting_final_day: "2027-06-20",
  announced_from: "2027-05-20",
  announced_until: "2027-06-30",
  apply_url: "https://example.com",
};

const marks: Marks = Object.fromEntries(
  STATUSES.map((status, i) => [
    `00000000-0000-4000-8000-00000000001${i}`,
    { status, reason: "사유" },
  ]),
);

const { edition: _, ...unnumbered } = aikuthon;
/** The same with its one team given in by hand, or changed. */
const withTeam = (stored: { rank: 1; name: string } | null, name: string): AikuthonForm => ({
  ...aikuthon,
  organizers: [member, guest],
  awards: {
    ...aikuthon.awards,
    teams: [{ key: "1", stored, rank: 1, name, people: [guest] }],
  },
});
const emptied = newAikuthon("2027-02-02");

const STEPS: Record<string, readonly Step[]> = {
  papers: [
    addNews(news(true), true),
    ...bothWays({ ...newNews(true, "2027-02-02"), title: "이전 제목" }, news(true), (a, b) =>
      updateNews(ID, a, b, true),
    ),
  ],
  news: [
    addNews(news(false), false),
    ...bothWays({ ...newNews(false, "2027-02-02"), title: "이전 제목" }, news(false), (a, b) =>
      updateNews(ID, a, b, false),
    ),
  ],
  projects: [
    addProject(project),
    ...bothWays({ ...newProject("26-2"), title: "이전 제목" }, project, (a, b) =>
      updateProject(ID, a, b),
    ),
    ...removeProjectFiles(ID, true, ["projects/a.webp"]),
  ],
  aikuthons: [
    addAikuthon(aikuthon),
    addAikuthon({ ...unnumbered, edition: "", kind: "joint", monthOnly: true }),
    ...bothWays({ ...emptied, name: "이전 이름" }, aikuthon, (a, b) => updateAikuthon(ID, a, b)),
    ...setAikuthonPeople(ID, emptied, withTeam(null, "팀")),
    ...setAikuthonPeople(ID, aikuthon, withTeam({ rank: 1, name: "팀" }, "새 이름")),
    ...setAikuthonPeople(ID, aikuthon, emptied),
  ],
  talks: [
    addTalk(ID, talk),
    ...bothWays({ ...newTalk({ number: 4, tracks: [] }, null), people: [guest] }, talk, (a, b) =>
      updateTalk(ID, a, b, [OTHER]),
    ),
  ],
  sessions: [
    addSessions({ ...noted(session), weeks: "3" }, 4),
    addSessions(noted(event), null),
    addPresentedSession(
      noted(session),
      4,
      "27-겨울",
      presenterRows({ number: 4, date: "2027-01-14" }, {}, { "": [member, guest] }, []),
    ),
    ...changeSession(
      session,
      noted(session),
      presenterRows({ number: 3, date: session.date }, { A: [member] }, { A: [], B: [guest] }, [
        "A",
        "B",
      ]),
      [3, 4, 5],
    ),
    ...changeSession(event, noted(event), [], null),
    ...changeSession(
      { ...event, note: "비고", until: "2027-01-09" },
      sessionForm(event, {}),
      [],
      null,
    ),
  ],
  members: [
    ...bothWays(person, officer, (a, b) => memberSteps(ID, a, b)),
    ...bothWays(org([]), org([member]), (a, b) => orgChanges(a, b, 8, OTHER)),
  ],
  recruitments: [
    ...roundSteps(null, round),
    ...bothWays(
      {
        ...roundForm(null),
        generation: "10",
        recruiting_start_day: "2027-05-01",
        recruiting_close_day: "2027-05-02",
        apply_url: "https://example.org",
      },
      round,
      roundSteps,
    ),
  ],
  attendance: [{ name: "attendance.take", args: takeArgs(ID, marks) }],
};

describe("what an editor sends", () => {
  it.each(Object.entries(STEPS))("is what its operations take: %s", (_name, steps) => {
    expect(steps.length).toBeGreaterThan(0);
    expect(refused(steps)).toEqual([]);
  });
});
