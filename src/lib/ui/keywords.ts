/**
 * Keywords typed one by one into pills (`KeywordInput`): a comma or Enter
 * turns what was typed into a pill, a pasted "a, b, c" into three. These are
 * the rules, apart from the component so they can be tested.
 */

/** Keywords being edited: the ones already pills, and the one still being typed. */
export type KeywordDraft = { keywords: string[]; typing: string };

export type KeywordLimits = {
  /** How many keywords at most. */
  max: number;
  /** How long one keyword may be. */
  length: number;
};

export const keywordDraft = (keywords: string[]): KeywordDraft => ({ keywords, typing: "" });

/** Adds `words` to `keywords`: trimmed, cut to length, no repeats (case aside), up to the limit. */
function add(keywords: string[], words: string[], limits: KeywordLimits): string[] {
  const next = [...keywords];
  for (const raw of words) {
    const word = raw.trim().slice(0, limits.length).trim();
    if (!word || next.length >= limits.max) continue;
    if (!next.some((keyword) => keyword.toLowerCase() === word.toLowerCase())) next.push(word);
  }
  return next;
}

/** The input's new text: every part before a comma becomes a pill; the rest stays typed. */
export function typeKeywords(
  draft: KeywordDraft,
  text: string,
  limits: KeywordLimits,
): KeywordDraft {
  const parts = text.split(/[,，]/);
  const typing = (parts.pop() ?? "").slice(0, limits.length);
  return { keywords: add(draft.keywords, parts, limits), typing: typing.trimStart() };
}

/** Enter, or leaving the field: what is typed becomes a pill. */
export const commitKeyword = (draft: KeywordDraft, limits: KeywordLimits): KeywordDraft => ({
  keywords: add(draft.keywords, [draft.typing], limits),
  typing: "",
});

/** The keywords a draft stands for, the one still being typed included: what a save sends. */
export const draftKeywords = (draft: KeywordDraft, limits: KeywordLimits): string[] =>
  commitKeyword(draft, limits).keywords;

export const removeKeyword = (draft: KeywordDraft, index: number): KeywordDraft => ({
  ...draft,
  keywords: draft.keywords.filter((_, i) => i !== index),
});
