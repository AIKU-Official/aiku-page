import { peopleArgs, type Person, samePeople, storedPerson } from "@/lib/members/people";
import { changedArgs, changeSteps, filledArgs } from "@/lib/ops/args";
import type { Step } from "@/lib/ops/steps";
import { draftKeywords, keywordDraft, type KeywordDraft } from "@/lib/ui/keywords";

import { TALK_KEYWORD_LIMITS } from "./talk-draft";
import type { ProgramSession, ProgramTalk } from "./types";

// A talk as those who run the program edit it (TalkEditor): made from what talks.list
// answers, checked, and turned into the operations that save it. A presenter's own form
// is talk-draft.

export type TalkForm = {
  people: Person[];
  title: string;
  keywords: KeywordDraft;
  /** The name of its track; "" in a run without tracks. */
  track: string;
  /** The number of the session it is in. */
  number: number | null;
  /** Its saved PDFs. */
  files: ProgramTalk["files"];
};

/** A talk as the operations answer with it. */
export type ListedTalk = {
  id: string;
  title: string;
  keywords: string[];
  track: string | null;
  speakers: { name: string; member_id: string | null }[];
  files: { id: string; name: string; bytes: number | null }[];
};

/** A new talk of a session, in the track shown on the page (`track`, its id) or else the first. */
export const newTalk = (
  { number, tracks }: Pick<ProgramSession, "number" | "tracks">,
  track: string | null,
): TalkForm => ({
  people: [],
  title: "",
  keywords: keywordDraft([]),
  track: (tracks.find((row) => row.id === track) ?? tracks[0])?.name ?? "",
  number,
  files: [],
});

/** A talk that exists; where its PDFs are only the page knows (`shown`). */
export const talkForm = (
  { number }: Pick<ProgramSession, "number">,
  listed: ListedTalk,
  shown: ProgramTalk["files"],
): TalkForm => ({
  people: listed.speakers.map(storedPerson),
  title: listed.title,
  keywords: keywordDraft(listed.keywords),
  track: listed.track ?? "",
  number,
  files: shown.filter((file) => listed.files.some((row) => row.id === file.id)),
});

/** Why a form cannot be saved yet, or null. */
export const talkProblem = ({ people }: TalkForm, lecture: boolean): string | null =>
  people.length ? null : `${lecture ? "강의자" : "발표자"}를 한 명 이상 입력해 주세요.`;

const fieldsOf = ({ title, keywords, track }: TalkForm) => ({
  title: title.trim(),
  keywords: draftKeywords(keywords, TALK_KEYWORD_LIMITS),
  ...(track ? { track } : {}),
});

export const addTalk = (session: string, form: TalkForm): Step => ({
  name: "talks.add",
  args: { session, ...peopleArgs(form.people, "speakers"), ...filledArgs(fieldsOf(form)) },
});

/** What makes a talk `saved` as one form into another, less the PDFs `drop`; moved last. */
export function updateTalk(
  talk: string,
  saved: TalkForm,
  form: TalkForm,
  drop: readonly string[],
): Step[] {
  const fields = {
    ...changedArgs(fieldsOf(saved), fieldsOf(form)),
    ...(samePeople(form.people, saved.people) ? {} : peopleArgs(form.people, "speakers")),
  };
  return [
    ...changeSteps("talks.update", { talk }, fields),
    ...changeSteps("talks.files_remove", { talk }, drop.length ? { files: drop } : {}),
    ...changeSteps("talks.move", { talk }, form.number === saved.number ? {} : { to: form.number }),
  ];
}
