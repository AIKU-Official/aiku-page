import { peopleArgs, type Person, samePeople, storedPerson } from "@/lib/members/people";
import { changedArgs, changeSteps, filledArgs } from "@/lib/ops/args";
import type { Step } from "@/lib/ops/steps";
import { draftKeywords, keywordDraft, type KeywordDraft } from "@/lib/ui/keywords";

// A project as its editor's form (ProjectEditor): made from what projects.get
// answers, checked, and turned into the operations that save it.

export const TAG_LIMITS = { max: 10, length: 60 };

export type ProjectForm = {
  season: string;
  title: string;
  oneLine: string;
  markdown: string;
  github: string;
  /** "1", "2", "3", or "" without a prize. */
  rank: string;
  leads: Person[];
  others: Person[];
  tags: KeywordDraft;
  /** The saved slides, as the PDF field shows them. */
  slides: { id: string; path: string; name: string; bytes: number | null }[];
  images: string[];
};

/** A project as projects.get answers with it. */
export type StoredProject = {
  season: string;
  title: string;
  one_line: string;
  markdown: string;
  github_url: string | null;
  award_rank: number | null;
  members: { name: string; role: string; member_id: string | null }[];
  tags: string[];
  presentation_path: string | null;
  presentation_name: string | null;
  image_paths: string[];
};

export const newProject = (season: string): ProjectForm => ({
  season,
  title: "",
  oneLine: "",
  markdown: "",
  github: "",
  rank: "",
  leads: [],
  others: [],
  tags: keywordDraft([]),
  slides: [],
  images: [],
});

/** A project's files as the form holds them, from projects.get or what projects.files_set answers. */
export const projectFiles = (
  stored: Pick<StoredProject, "presentation_path" | "presentation_name" | "image_paths">,
): Pick<ProjectForm, "slides" | "images"> => ({
  slides: stored.presentation_path
    ? [
        {
          id: stored.presentation_path,
          path: stored.presentation_path,
          name: stored.presentation_name ?? "발표자료.pdf",
          bytes: null,
        },
      ]
    : [],
  images: stored.image_paths,
});

export const projectForm = (stored: StoredProject): ProjectForm => ({
  season: stored.season,
  title: stored.title,
  oneLine: stored.one_line,
  markdown: stored.markdown,
  github: stored.github_url ?? "",
  rank: stored.award_rank ? String(stored.award_rank) : "",
  leads: stored.members.filter((row) => row.role === "lead").map(storedPerson),
  others: stored.members.filter((row) => row.role !== "lead").map(storedPerson),
  tags: keywordDraft(stored.tags),
  ...projectFiles(stored),
});

/** The fields that are one argument each. */
const fieldsOf = (form: ProjectForm) => ({
  season: form.season,
  title: form.title.trim(),
  one_line: form.oneLine.trim(),
  markdown: form.markdown,
  github_url: form.github.trim(),
  award_rank: form.rank ? Number(form.rank) : null,
});

const refs = (people: readonly Person[]) => people.map((person) => person.ref);
const participants = (form: ProjectForm) => peopleArgs([...form.leads, ...form.others], "members");
const tagsOf = (form: ProjectForm) => draftKeywords(form.tags, TAG_LIMITS);

/** Why a form cannot be saved yet, or null; `before` for a project that exists, which keeps a lead it has. */
export function projectProblem(before: ProjectForm | null, form: ProjectForm): string | null {
  if (!form.title.trim()) return "제목을 입력해 주세요.";
  return before && !form.leads.length && before.leads.length
    ? "팀장을 한 명 이상 입력해 주세요."
    : null;
}

export const addProject = (form: ProjectForm): Step => ({
  name: "projects.add",
  args: filledArgs({
    ...fieldsOf(form),
    ...participants(form),
    leads: refs(form.leads),
    tags: tagsOf(form),
  }),
});

export function updateProject(id: string, before: ProjectForm, form: ProjectForm): Step[] {
  const people = !samePeople(form.leads, before.leads) || !samePeople(form.others, before.others);
  const tags = tagsOf(form);
  const had = tagsOf(before);
  return changeSteps(
    "projects.update",
    { project: id },
    {
      ...changedArgs(fieldsOf(before), fieldsOf(form)),
      ...(people ? participants(form) : {}),
      ...(people && form.leads.length ? { leads: refs(form.leads) } : {}),
      ...(tags.join("\n") === had.join("\n") ? {} : tags.length ? { tags } : { remove_tags: had }),
    },
  );
}

/** Taking off its slides, where no others replace them, and pictures. */
export const removeProjectFiles = (id: string, slides: boolean, images: readonly string[]) =>
  changeSteps(
    "projects.files_set",
    { project: id },
    {
      ...(slides ? { presentation: null } : {}),
      ...(images.length ? { images_remove: images } : {}),
    },
  );

/** The form's files once those are taken off. */
export const withoutFiles = (
  { slides, images }: ProjectForm,
  noSlides: boolean,
  gone: readonly string[],
): Pick<ProjectForm, "slides" | "images"> => ({
  slides: noSlides ? [] : slides,
  images: images.filter((path) => !gone.includes(path)),
});
