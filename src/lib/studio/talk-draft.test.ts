import { describe, expect, it } from "vitest";

import {
  emptyFields,
  emptyFieldsNotice,
  keepDraft,
  reopenedDraft,
  talkDraft,
  unsavedDraft,
} from "./talk-draft";

const slides = (...ids: string[]) =>
  ids.map((id) => ({ id, path: `talks/t/${id}.pdf`, name: `${id}.pdf`, bytes: 1 }));
const pdf = (name: string) => new File(["%PDF"], name);

describe("a presenter's form", () => {
  const talk = { id: "t", title: "VLA", keywords: ["Robotics"], files: slides("old") };

  it("needs a title, a keyword and a PDF", () => {
    expect(emptyFields(talkDraft(talk), talk)).toEqual([]);
    const blank = { id: "t", title: "", keywords: [], files: [] };
    expect(emptyFields(talkDraft(blank), blank)).toEqual(["title", "keywords", "files"]);
    // A keyword still being typed counts.
    const typing = { ...talkDraft(talk), keywords: { keywords: [], typing: "VLA" } };
    expect(emptyFields(typing, talk)).toEqual([]);
  });

  it("counts the slides as they will be after the save", () => {
    const taken = { ...talkDraft(talk), title: " ", drop: ["old"] };
    expect(emptyFields(taken, talk)).toEqual(["title", "files"]);
    expect(emptyFields({ ...taken, added: [pdf("new.pdf")] }, talk)).toEqual(["title"]);
  });

  it("says what is missing in one sentence", () => {
    expect(emptyFieldsNotice(["title"])).toBe("저장하려면 제목을 입력해 주세요.");
    expect(emptyFieldsNotice(["files"])).toBe("저장하려면 발표자료를 업로드해 주세요.");
    expect(emptyFieldsNotice(["title", "keywords"])).toBe(
      "저장하려면 제목, 키워드를 입력해 주세요.",
    );
  });

  it("keeps what a save refused half way did not get to", () => {
    const [first, second] = [pdf("1.pdf"), pdf("2.pdf")];
    const draft = { ...talkDraft(talk), drop: ["old", "older"], added: [first, second] };
    expect(unsavedDraft(draft, null, 0)).toEqual(draft);
    const left = unsavedDraft(draft, { files: slides("older", "new") }, 1);
    expect(left.drop).toEqual(["older"]);
    expect(left.added).toEqual([second]);
  });

  it("opens with what was typed before", () => {
    const typed = { ...talkDraft(talk), title: "VLA 2" };
    expect(reopenedDraft(keepDraft(typed, talk), talk)).toBe(typed);
    // Another talk's draft is not this one's.
    expect(reopenedDraft(keepDraft(typed, talk), { ...talk, id: "u" }).title).toBe("VLA");
    expect(reopenedDraft(null, talk)).toEqual(talkDraft(talk));
  });

  it("keeps nothing of a form that was only looked at", () => {
    const draft = talkDraft(talk);
    expect(keepDraft(draft, talk)).toBeNull();
    for (const change of [
      { title: "VLA 2" },
      { keywords: { keywords: ["Robotics"], typing: "V" } },
      { keywords: { keywords: [], typing: "" } },
      { drop: ["old"] },
      { added: [pdf("new.pdf")] },
    ]) {
      expect(keepDraft({ ...draft, ...change }, talk)).not.toBeNull();
    }
  });

  it("opens with the talk once it has changed since", () => {
    const kept = keepDraft({ ...talkDraft(talk), title: "VLA 2" }, talk);
    for (const now of [
      { ...talk, title: "World models" },
      { ...talk, keywords: ["Robotics", "VLA"] },
      { ...talk, files: slides("new") },
    ]) {
      expect(reopenedDraft(kept, now)).toEqual(talkDraft(now));
    }
  });
});
