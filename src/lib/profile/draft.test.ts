import { describe, expect, it } from "vitest";

import { draftedProfile, profileDraft } from "./draft";
import { emptyProfile, PROFILE_LIMITS } from "./profile";

describe("a profile being edited", () => {
  it("holds what is not said as empty text, for the fields", () => {
    const draft = profileDraft({ ...emptyProfile, githubUrl: "https://github.com/aiku" });
    expect(draft).toMatchObject({ githubUrl: "https://github.com/aiku", linkedinUrl: "" });
  });

  it("is sent with the keyword still being typed, and no more than a profile holds", () => {
    const draft = profileDraft({ ...emptyProfile, focus: ["Vision"] });
    draft.focus.typing = " RL ";
    expect(draftedProfile(draft).focus).toEqual(["Vision", "RL"]);

    draft.focus.keywords = Array.from({ length: PROFILE_LIMITS.focus }, (_, i) => `keyword ${i}`);
    expect(draftedProfile(draft).focus).toHaveLength(PROFILE_LIMITS.focus);
  });
});
