import { describe, expect, it } from "vitest";

import {
  addProject,
  newProject,
  projectForm,
  projectProblem,
  removeProjectFiles,
  type StoredProject,
  updateProject,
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
});
