import { describe, expect, it } from "vitest";

import { addTalk, type ListedTalk, newTalk, talkForm, talkProblem, updateTalk } from "./talk-edits";

const cv = { id: "a", label: "CV", name: "Computer Vision" };
const nlp = { id: "b", label: "NLP", name: "Natural Language Processing" };
const session = { number: 3, tracks: [cv, nlp] };
const listed: ListedTalk = {
  id: "t",
  title: "VLA",
  keywords: ["Robotics"],
  track: "Computer Vision",
  speakers: [
    { name: "홍길동", member_id: "m1" },
    { name: "손님", member_id: null },
  ],
  files: [{ id: "f1", name: "a.pdf", bytes: 1 }],
};
const file = { id: "f1", path: "talks/t/a.pdf", name: "a.pdf", bytes: 1 };
const stored = talkForm(session, listed, [file, { ...file, id: "gone" }]);

describe("a talk being edited", () => {
  it("has its presenters off the roster too, and the PDFs that are still there", () => {
    expect(stored.people.map((person) => person.name)).toEqual(["홍길동", "손님"]);
    expect(stored.files).toEqual([file]);
  });

  it("starts a new one in the track shown, else the first", () => {
    expect(newTalk(session, "b").track).toBe("Natural Language Processing");
    expect(newTalk(session, null).track).toBe("Computer Vision");
    expect(newTalk({ number: 3, tracks: [] }, "b").track).toBe("");
  });

  it("needs a presenter", () => {
    expect(talkProblem(stored, false)).toBeNull();
    expect(talkProblem({ ...stored, people: [] }, false)).toBe(
      "발표자를 한 명 이상 입력해 주세요.",
    );
    expect(talkProblem({ ...stored, people: [] }, true)).toMatch(/^강의자를/);
  });

  it("adds what is filled in", () => {
    const people = [stored.people[0]];
    expect(addTalk("s", { ...newTalk({ number: 3, tracks: [] }, null), people }).args).toEqual({
      session: "s",
      speakers: ["m1"],
    });
    expect(addTalk("s", stored).args).toEqual({
      session: "s",
      speakers: ["m1"],
      guests: ["손님"],
      title: "VLA",
      keywords: ["Robotics"],
      track: "Computer Vision",
    });
  });

  it("sends only what is not as it is saved, and moves the talk last", () => {
    expect(updateTalk("t", stored, stored, [])).toEqual([]);
    const form = {
      ...stored,
      people: [stored.people[0]],
      title: " VLA 2 ",
      keywords: { keywords: ["Robotics"], typing: "VLA" },
      number: 5,
    };
    expect(updateTalk("t", stored, form, ["f1"])).toEqual([
      {
        name: "talks.update",
        args: { talk: "t", title: "VLA 2", keywords: ["Robotics", "VLA"], speakers: ["m1"] },
      },
      { name: "talks.files_remove", args: { talk: "t", files: ["f1"] } },
      { name: "talks.move", args: { talk: "t", to: 5 } },
    ]);
    // Taken back after a save whose upload was refused: compared with what is saved by then.
    expect(updateTalk("t", form, { ...form, title: "VLA" }, [])).toEqual([
      { name: "talks.update", args: { talk: "t", title: "VLA" } },
    ]);
  });
});
