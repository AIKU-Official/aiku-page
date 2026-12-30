// A presenter's form for their talk: what is typed in it, what it must have
// before it is saved, and what is left of it when a save stops half way.
// Pure, safe to import anywhere.

import { draftKeywords, keywordDraft, type KeywordDraft } from "@/lib/ui/keywords";
import { objectParticle } from "@/lib/ui/korean";

import { TALK_LIMITS } from "./session-page";
import type { ProgramTalk } from "./types";

export const TALK_KEYWORD_LIMITS = { max: TALK_LIMITS.keywords, length: TALK_LIMITS.keyword };

/**
 * What the presenter has typed in their talk's form and not saved: its title
 * and keywords, the saved slides they took down (`drop`) and the new one
 * picked (`added`), which goes up on 저장.
 */
export type TalkDraft = {
  talkId: string;
  title: string;
  keywords: KeywordDraft;
  drop: string[];
  added: File[];
};

export const talkDraft = (talk: Pick<ProgramTalk, "id" | "title" | "keywords">): TalkDraft => ({
  talkId: talk.id,
  title: talk.title,
  keywords: keywordDraft(talk.keywords),
  drop: [],
  added: [],
});

/** What is stored of a talk, and what the form shows of it. */
type SavedTalk = Pick<ProgramTalk, "id" | "title" | "keywords" | "files">;

/** A draft kept while its form is closed, with the talk as it was when it was typed. */
export type KeptDraft = { draft: TalkDraft; over: string };

/** All a talk holds, as one string: it is another once anyone has changed the talk. */
const contents = ({ title, keywords, files }: SavedTalk) =>
  JSON.stringify([title, keywords, files.map((file) => file.id)]);

/** What to keep of a form that is closed: null when it says nothing the talk does not. */
export function keepDraft(draft: TalkDraft, talk: SavedTalk): KeptDraft | null {
  const { title, keywords, drop, added } = draft;
  const same =
    title === talk.title &&
    !keywords.typing &&
    keywords.keywords.join("\n") === talk.keywords.join("\n") &&
    !drop.length &&
    !added.length;
  return same ? null : { draft, over: contents(talk) };
}

/**
 * What the form opens with: what was typed before, unless the talk has changed since
 * (saved from another tab, or by whoever runs the program), and else the talk itself.
 */
export const reopenedDraft = (kept: KeptDraft | null, talk: SavedTalk): TalkDraft =>
  kept?.draft.talkId === talk.id && kept.over === contents(talk) ? kept.draft : talkDraft(talk);

export type RequiredField = "title" | "keywords" | "files";
const REQUIRED_LABELS: Record<RequiredField, string> = {
  title: "제목",
  keywords: "키워드",
  files: "발표자료",
};

/** The fields still empty: a talk is saved with a title, a keyword and a PDF at least. */
export function emptyFields(draft: TalkDraft, talk: Pick<ProgramTalk, "files">): RequiredField[] {
  const slides = talk.files.filter((file) => !draft.drop.includes(file.id)).length;
  return [
    ...(draft.title.trim() ? [] : (["title"] as const)),
    ...(draftKeywords(draft.keywords, TALK_KEYWORD_LIMITS).length ? [] : (["keywords"] as const)),
    ...(slides + draft.added.length ? [] : (["files"] as const)),
  ];
}

/** "저장하려면 제목, 키워드를 입력해 주세요." */
export function emptyFieldsNotice(fields: RequiredField[]) {
  const names = fields.map((field) => REQUIRED_LABELS[field]).join(", ");
  const verb = fields.length === 1 && fields[0] === "files" ? "업로드해" : "입력해";
  return `저장하려면 ${names}${objectParticle(names)} ${verb} 주세요.`;
}

/**
 * What stays in the form when a save was refused half way: less the slides that
 * are gone from the talk as it now stands (null when nothing was saved), and
 * less the first `sent` of the new ones, which are up.
 */
export const unsavedDraft = (
  draft: TalkDraft,
  now: Pick<ProgramTalk, "files"> | null,
  sent: number,
): TalkDraft => ({
  ...draft,
  drop: now ? draft.drop.filter((id) => now.files.some((file) => file.id === id)) : draft.drop,
  added: draft.added.slice(sent),
});
