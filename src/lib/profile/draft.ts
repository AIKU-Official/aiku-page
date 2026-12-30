import { draftKeywords, type KeywordDraft, keywordDraft } from "@/lib/ui/keywords";

import { type MemberProfile, PROFILE_LIMITS } from "./profile";

// A profile while its member edits it. Safe to import from client code.

/** What of a profile is one line or one paragraph of text; empty when nothing is said. */
export type ProfileText =
  | "headline"
  | "tagline"
  | "bio"
  | "contactEmail"
  | "githubUrl"
  | "instagramUrl"
  | "linkedinUrl"
  | "websiteUrl";

export type ProfileDraft = Omit<MemberProfile, ProfileText | "focus"> &
  Record<ProfileText, string> & {
    /** Pills while editing, and the keyword still being typed. */
    focus: KeywordDraft;
  };

export const FOCUS_LIMITS = { max: PROFILE_LIMITS.focus, length: PROFILE_LIMITS.keyword };

export const profileDraft = (profile: MemberProfile): ProfileDraft => ({
  ...profile,
  contactEmail: profile.contactEmail ?? "",
  githubUrl: profile.githubUrl ?? "",
  instagramUrl: profile.instagramUrl ?? "",
  linkedinUrl: profile.linkedinUrl ?? "",
  websiteUrl: profile.websiteUrl ?? "",
  focus: keywordDraft(profile.focus),
});

/** What a save sends; the server reads an empty text as none. */
export const draftedProfile = (draft: ProfileDraft) => ({
  ...draft,
  focus: draftKeywords(draft.focus, FOCUS_LIMITS),
});
