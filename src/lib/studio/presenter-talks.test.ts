import { beforeEach, describe, expect, it, vi } from "vitest";

import { todayInKorea } from "@/lib/time/days";

import { PresenterTalks } from "./presenter-talks";
import { ONE_TALK_FILE } from "./session-page";
import type { StoredTalk, TalkSession } from "./talk-repository";

vi.mock("server-only", () => ({}));

const state = vi.hoisted(() => ({
  session: null as unknown,
  talk: null as unknown,
  given: false,
  writes: [] as string[],
}));

vi.mock("./talk-repository", () => ({
  TalkRepository: class {
    session = async () => state.session;
    find = async () => state.talk;
    givenIn = async () => state.given;
    add = async (_: string, track: string | null) => void state.writes.push(`add ${track}`);
    update = async () => void state.writes.push("update");
    addFile = async () => void state.writes.push("addFile");
    removeFile = async () => void state.writes.push("removeFile");
    removeFiles = async () => void state.writes.push("removeFiles");
  },
}));
vi.mock("./session-repository", () => ({
  SessionRepository: class {
    find = async (_: string, id: string) => ({ id });
  },
}));
vi.mock("@/lib/storage/server", () => ({
  removeObjects: async (paths: string[]) => void state.writes.push(`remove ${paths.join()}`),
  newUpload: async (scope: string, id: string, name: string) => ({
    path: `${scope}/${id}/1-x-${name}`,
  }),
}));

const session: TalkSession = {
  id: "s1",
  program: "senior-momentum",
  date: todayInKorea(),
  number: 3,
  membersWrite: true,
  tracks: ["cv", "nlp"],
};
const talk: StoredTalk = { id: "t1", sessionId: "s1", speakers: ["me"], files: [] };
const talks = new PresenterTalks({ id: "me", name: "홍길동" });
const pdf = { path: "talks/t1/1-x-a.pdf", name: "a.pdf", bytes: 10 };

describe("PresenterTalks", () => {
  beforeEach(() => {
    state.session = session;
    state.talk = talk;
    state.given = false;
    state.writes = [];
  });

  it("changes nothing of a talk somebody else gives", async () => {
    state.talk = { ...talk, speakers: ["other"] };
    const refused = "본인의 발표만 수정할 수 있습니다.";
    await expect(talks.save("t1", { title: "", keywords: [] })).rejects.toThrow(refused);
    await expect(talks.requestUpload("t1", "a.pdf", 10)).rejects.toThrow(refused);
    await expect(talks.addFile("t1", pdf)).rejects.toThrow(refused);
    await expect(talks.reset("t1")).rejects.toThrow(refused);
    await expect(talks.removeFile("t1", "f1")).rejects.toThrow(refused);
    state.talk = null;
    await expect(talks.reset("t1")).rejects.toThrow(refused);
    expect(state.writes).toEqual([]);
  });

  it("writes only on sessions whose pages members write", async () => {
    const refused = "이 일정에는 발표를 직접 추가할 수 없습니다.";
    for (const closed of [
      null,
      { ...session, program: null },
      { ...session, membersWrite: false },
      { ...session, number: null },
    ]) {
      state.session = closed;
      await expect(talks.add("s1", "cv")).rejects.toThrow(refused);
      await expect(talks.save("t1", { title: "", keywords: [] })).rejects.toThrow(refused);
    }
    expect(state.writes).toEqual([]);
  });

  it("adds a talk in one of the run's tracks, for two weeks", async () => {
    await expect(talks.add("s1", null)).rejects.toThrow("발표할 트랙을 선택해 주세요.");
    await expect(talks.add("s1", "rl")).rejects.toThrow("발표할 트랙을 선택해 주세요.");
    expect(await talks.add("s1", "cv")).toEqual({ id: "s1" });
    state.session = { ...session, tracks: [] };
    await talks.add("s1", "cv");
    expect(state.writes).toEqual(["add cv", "add null"]);
    state.session = { ...session, date: "2026-01-01" };
    await expect(talks.add("s1", "cv")).rejects.toThrow("14일 뒤까지");
  });

  it("keeps one PDF to a talk, under the talk's own key", async () => {
    await expect(talks.requestUpload("t1", "a.pptx", 10)).rejects.toThrow("PDF");
    await expect(talks.requestUpload("t1", "a.pdf", 60 * 1024 * 1024)).rejects.toThrow("50MB");
    expect((await talks.requestUpload("t1", "a.pdf", 10)).path).toMatch(/^talks\/t1\/.+\.pdf$/);
    await expect(talks.addFile("t1", { ...pdf, path: "talks/t2/1-x-a.pdf" })).rejects.toThrow(
      "다시 업로드해 주세요.",
    );
    await talks.addFile("t1", pdf);
    state.talk = { ...talk, files: [{ id: "f1", path: "talks/t1/1-x-old.pdf" }] };
    await expect(talks.requestUpload("t1", "a.pdf", 10)).rejects.toThrow(ONE_TALK_FILE);
    await expect(talks.addFile("t1", pdf)).rejects.toThrow(ONE_TALK_FILE);
    // The second file is taken out of storage again; the first stays.
    expect(state.writes).toEqual(["addFile", `remove ${pdf.path}`]);
  });

  it("does nothing twice when asked again", async () => {
    // The first answer was lost: what it did is there, and is what the second one says.
    state.given = true;
    expect(await talks.add("s1", "cv")).toEqual({ id: "s1" });
    state.talk = { ...talk, files: [{ id: "f1", path: pdf.path }] };
    expect(await talks.addFile("t1", pdf)).toEqual({ id: "s1" });
    expect(await talks.removeFile("t1", "f0")).toEqual({ id: "s1" });
    expect(state.writes).toEqual([]);
    await talks.removeFile("t1", "f1");
    expect(state.writes).toEqual(["removeFile", `remove ${pdf.path}`]);
  });
});
