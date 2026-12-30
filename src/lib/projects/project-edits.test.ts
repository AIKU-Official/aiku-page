import { describe, expect, it } from "vitest";

import {
  addProject,
  newProject,
  projectFiles,
  projectForm,
  projectProblem,
  removeProjectFiles,
  type StoredProject,
  updateProject,
  withoutFiles,
} from "./project-edits";

const stored: StoredProject = {
  season: "26-1",
  title: "이미지 검색",
  one_line: "",
  markdown: "본문",
  github_url: null,
  award_rank: null,
  members: [
    { name: "홍길동", role: "lead", member_id: "m1" },
    { name: "외부인", role: "member", member_id: null },
  ],
  tags: ["CV"],
  presentation_path: null,
  presentation_name: null,
  image_paths: [],
};
const before = projectForm(stored);
const guest = { ref: "손님", name: "손님", guest: true };

describe("a project being edited", () => {
  it("sends nothing when nothing changed", () => {
    expect(updateProject("p", before, projectForm(stored))).toEqual([]);
    expect(removeProjectFiles("p", false, [])).toEqual([]);
  });

  it("gives everyone and the leads when either list changed", () => {
    expect(updateProject("p", before, { ...before, others: [guest] })).toEqual([
      {
        name: "projects.update",
        args: { project: "p", members: ["m1"], guests: ["손님"], leads: ["m1"] },
      },
    ]);
  });

  it("takes the tags off by name when none is left", () => {
    const tags = { keywords: [], typing: "" };
    expect(updateProject("p", before, { ...before, tags })).toEqual([
      { name: "projects.update", args: { project: "p", remove_tags: ["CV"] } },
    ]);
  });

  it("compares with a form that was saved, its typed keyword included, as with what was read", () => {
    const saved = { ...newProject("26-2"), title: "가", tags: { keywords: ["CV"], typing: "NLP" } };
    expect(updateProject("p", saved, saved)).toEqual([]);
    expect(updateProject("p", { ...saved, oneLine: "설명" }, { ...saved, title: "나" })).toEqual([
      { name: "projects.update", args: { project: "p", title: "나", one_line: "" } },
    ]);
  });

  it("gives a new one what is filled in", () => {
    const form = { ...newProject("26-2"), title: " 새 프로젝트 ", rank: "2" };
    expect(addProject(form)).toEqual({
      name: "projects.add",
      args: { season: "26-2", title: "새 프로젝트", award_rank: 2 },
    });
  });

  it("asks for a title, and for a lead where there was one", () => {
    expect(projectProblem(null, newProject("26-2"))).toBe("제목을 입력해 주세요.");
    expect(projectProblem(null, { ...newProject("26-2"), title: "가" })).toBeNull();
    expect(projectProblem(before, { ...before, leads: [] })).toBe(
      "팀장을 한 명 이상 입력해 주세요.",
    );
  });

  it("keeps count of the files that went up and of those taken off", () => {
    const files = {
      presentation_path: "projects/p/a.pdf",
      presentation_name: "발표.pdf",
      image_paths: ["projects/p/1.png", "projects/p/2.png"],
    };
    const form = { ...before, ...projectFiles(files) };
    expect(form).toEqual(projectForm({ ...stored, ...files }));
    expect(withoutFiles(form, false, ["projects/p/1.png"])).toEqual({
      slides: form.slides,
      images: ["projects/p/2.png"],
    });
    expect(withoutFiles(form, true, [])).toEqual({ slides: [], images: form.images });
  });
});
