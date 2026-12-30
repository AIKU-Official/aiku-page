import { type Person, samePeople, storedPerson } from "@/lib/members/people";
import { changedArgs, changeSteps, filledArgs } from "@/lib/ops/args";
import type { Step } from "@/lib/ops/steps";

// A paper, or an award or notice, as its editor's form (NewsEditor): made from what
// publications.list or news.list answers, checked, and turned into the operation that saves
// it. The two areas are two faces of one table, so each function is told which by `paper`.

export type NewsForm = {
  /** award or notice; a paper stays one. */
  kind: string;
  title: string;
  venue: string;
  date: string;
  people: Person[];
  /** Which author each member is, by their ref: "1*", "3", "" when not known. */
  positions: Record<string, string>;
  count: string;
  summary: string;
  link: string;
  linkLabel: string;
  arxiv: string;
  huggingface: string;
  github: string;
  project: string;
};

/** An item as publications.list and news.list answer with it. */
export type StoredNews = {
  id: string;
  kind?: string;
  title: string;
  venue: string;
  members: { name: string; member_id: string; author_position?: string | null }[];
  summary: string;
  link_url: string | null;
  link_label?: string;
  arxiv_url?: string | null;
  huggingface_url?: string | null;
  github_url?: string | null;
  project_url?: string | null;
  people_count: number | null;
  published_on: string | null;
};

export const newNews = (paper: boolean, today: string): NewsForm => ({
  kind: paper ? "paper" : "award",
  title: "",
  venue: "",
  date: today,
  people: [],
  positions: {},
  count: "",
  summary: "",
  link: "",
  linkLabel: "",
  arxiv: "",
  huggingface: "",
  github: "",
  project: "",
});

export const newsForm = (stored: StoredNews): NewsForm => ({
  kind: stored.kind ?? "paper",
  title: stored.title,
  venue: stored.venue ?? "",
  date: stored.published_on ?? "",
  people: stored.members.map(storedPerson),
  positions: Object.fromEntries(
    stored.members.map((row) => [row.member_id, row.author_position ?? ""]),
  ),
  count: stored.people_count ? String(stored.people_count) : "",
  summary: stored.summary ?? "",
  link: stored.link_url ?? "",
  linkLabel: stored.link_label ?? "",
  arxiv: stored.arxiv_url ?? "",
  huggingface: stored.huggingface_url ?? "",
  github: stored.github_url ?? "",
  project: stored.project_url ?? "",
});

/** The arguments of publications.* or news.*, but for the members. */
const fieldsOf = (form: NewsForm, paper: boolean) => ({
  title: form.title.trim(),
  venue: form.venue.trim(),
  published_on: form.date.trim(),
  people_count: Number(form.count) || 0,
  summary: form.summary.trim(),
  link_url: form.link.trim(),
  ...(paper
    ? {
        arxiv_url: form.arxiv.trim(),
        huggingface_url: form.huggingface.trim(),
        github_url: form.github.trim(),
        project_url: form.project.trim(),
      }
    : { kind: form.kind, link_label: form.linkLabel.trim() }),
});

const positionOf = (form: NewsForm, person: Person) => form.positions[person.ref]?.trim() ?? "";

const membersOf = (form: NewsForm, paper: boolean) => ({
  members: form.people.map((person) => person.ref),
  ...(paper && form.people.length
    ? { author_positions: form.people.map((person) => positionOf(form, person) || "0") }
    : {}),
});

/** Why a form cannot be saved yet, or null. */
export function newsProblem(form: NewsForm): string | null {
  if (!form.title.trim())
    return form.kind === "award" ? "수상 내용을 입력해 주세요." : "제목을 입력해 주세요.";
  const wrong = form.people.find(
    (person) => !/^([1-9]\d{0,3}\*?|0)?$/.test(positionOf(form, person)),
  );
  return wrong ? `${wrong.name}의 저자 순서는 3 또는 1*처럼 입력해 주세요.` : null;
}

export function addNews(form: NewsForm, paper: boolean): Step {
  const { people_count, ...args } = { ...fieldsOf(form, paper), ...membersOf(form, paper) };
  return {
    name: paper ? "publications.add" : "news.add",
    args: {
      ...filledArgs({ ...args, people_count: people_count || null }),
      // Left empty on purpose: without it the day would be today's.
      published_on: args.published_on,
    },
  };
}

export function updateNews(id: string, before: NewsForm, form: NewsForm, paper: boolean): Step[] {
  const people =
    !samePeople(form.people, before.people) ||
    form.people.some(({ ref }) => form.positions[ref] !== before.positions[ref]);
  const change = {
    ...changedArgs(fieldsOf(before, paper), fieldsOf(form, paper)),
    ...(people ? membersOf(form, paper) : {}),
  };
  return paper
    ? changeSteps("publications.update", { publication: id }, change)
    : changeSteps("news.update", { news: id }, change);
}

export const removeNews = (id: string, paper: boolean): Step =>
  paper
    ? { name: "publications.remove", args: { publications: [id] } }
    : { name: "news.remove", args: { news: [id] } };
