import { describe, expect, it } from "vitest";

import {
  addAikuthon,
  addedAikuthon,
  aikuthonForm,
  aikuthonProblem,
  goesWithAikuthon,
  newAikuthon,
  revealAikuthon,
  setAikuthonPeople,
  type StoredAikuthon,
  updateAikuthon,
} from "./aikuthon-edits";

const stored: StoredAikuthon = {
  id: "a",
  kind: "edition",
  edition: 5,
  format: "datathon",
  name: "제5회 AIKUTHON",
  starts_on: "2026-05-02",
  date_precision: "day",
  ends_on: "2026-05-03",
  venue: "우정정보관",
  mode: "offline",
  overnight: true,
  team_size_min: 3,
  team_size_max: 4,
  platform: "Kaggle",
  task_title: "분류",
  task_description: "",
  metric: "Macro F1",
  competition_url: null,
  task_reveal: "now",
  announced_from: null,
  apply_start_day: null,
  apply_close_day: null,
  apply_url: null,
  announced_until: null,
  tags: ["CV"],
  tracks: [],
  co_hosts: [],
  supervisors: [],
  sponsors: [],
  organizers: [{ name: "홍길동", member_id: "m1" }],
  awards: [
    { rank: 1, prize: "대상", team_name: "유자", members: [{ name: "김철수", member_id: "m2" }] },
  ],
};
const before = aikuthonForm(stored);

describe("an AIKUTHON being edited", () => {
  it("sends nothing when nothing changed", () => {
    expect(updateAikuthon("a", before, aikuthonForm(stored))).toEqual([]);
    expect(setAikuthonPeople("a", before, aikuthonForm(stored))).toEqual([]);
  });

  it("sends only what changed, a keyword still being typed included", () => {
    const tags = { keywords: ["CV"], typing: "NLP" };
    const form = { ...before, venue: " 백주년기념관 ", lists: { ...before.lists, tags } };
    expect(updateAikuthon("a", before, form)).toEqual([
      {
        name: "aikuthons.update",
        args: { aikuthon: "a", venue: "백주년기념관", tags: ["CV", "NLP"] },
      },
    ]);
  });

  it("keeps a month alone as its first day, without an end", () => {
    expect(updateAikuthon("a", before, { ...before, monthOnly: true })).toEqual([
      {
        name: "aikuthons.update",
        args: { aikuthon: "a", starts_on: "2026-05-01", date_precision: "month", ends_on: "" },
      },
    ]);
  });

  it("sends the applications as entered, and empties them for a contest known by its month", () => {
    const form = {
      ...before,
      applyStartDay: "2026-04-20",
      applyCloseDay: "2026-04-28",
      applyUrl: " https://forms.gle/x ",
    };
    expect(updateAikuthon("a", before, form)).toEqual([
      {
        name: "aikuthons.update",
        args: {
          aikuthon: "a",
          apply_start_day: "2026-04-20",
          apply_close_day: "2026-04-28",
          apply_url: "https://forms.gle/x",
        },
      },
    ]);
    const scheduled = aikuthonForm({
      ...stored,
      apply_start_day: "2026-04-20",
      apply_close_day: "2026-04-28",
    });
    expect(updateAikuthon("a", scheduled, { ...scheduled, monthOnly: true })[0].args).toMatchObject(
      { date_precision: "month", apply_start_day: "", apply_close_day: "" },
    );
  });

  it("says when the task is public as its own step, and a new one is public from the day", () => {
    expect(revealAikuthon("a", before, before)).toEqual([]);
    expect(revealAikuthon("a", { ...before, reveal: "contest_day" }, before)).toEqual([
      { name: "aikuthons.reveal", args: { aikuthon: "a", when: "now" } },
    ]);
    expect(revealAikuthon("a", before, { ...before, reveal: "never" })).toEqual([
      { name: "aikuthons.reveal", args: { aikuthon: "a", when: "never" } },
    ]);
    expect(newAikuthon("2027-05-01").reveal).toBe("contest_day");
    expect(aikuthonForm({ ...stored, task_reveal: "never" }).reveal).toBe("never");
  });

  it("asks for both application days, and for them before a link", () => {
    expect(aikuthonProblem({ ...before, applyStartDay: "2026-04-20" })).toBe(
      "참가 신청 시작일과 마감일을 함께 선택해 주세요.",
    );
    expect(aikuthonProblem({ ...before, applyUrl: "https://forms.gle/x" })).toBe(
      "참가 신청 링크는 신청 기간과 함께 입력해 주세요.",
    );
  });

  it("puts a new one's people under it once it is made", () => {
    const empty = newAikuthon("2027-05-01");
    const form = { ...empty, edition: "6", organizers: before.organizers };
    expect(addAikuthon(form)).toEqual({
      name: "aikuthons.add",
      args: {
        kind: "edition",
        edition: 6,
        format: "datathon",
        starts_on: "2027-05-01",
        date_precision: "day",
        mode: "offline",
      },
    });
    expect(setAikuthonPeople("b", empty, form)).toEqual([
      { name: "aikuthons.organizers_set", args: { aikuthon: "b", members: ["m1"] } },
    ]);
  });

  it("leaves a new one's people to be saved when only its fields were", () => {
    const empty = newAikuthon("2027-05-01");
    const form = { ...empty, edition: "6", venue: "백주년기념관", organizers: before.organizers };
    const saved = addedAikuthon(empty, form);
    expect(updateAikuthon("b", saved, form)).toEqual([]);
    expect(setAikuthonPeople("b", saved, form)).toHaveLength(1);
    expect(updateAikuthon("b", saved, { ...form, venue: "" })).toEqual([
      { name: "aikuthons.update", args: { aikuthon: "b", venue: "" } },
    ]);
  });

  it("says what is missing: the number of a regular one, the name of another, a team's members", () => {
    const empty = newAikuthon("2027-05-01");
    expect(aikuthonProblem(empty)).toBe("회차를 입력해 주세요.");
    expect(aikuthonProblem({ ...empty, kind: "joint" })).toBe("이름을 입력해 주세요.");
    expect(aikuthonProblem({ ...before, starts: "" })).toBe("시작일을 선택해 주세요.");
    const [team] = before.awards.teams;
    const awards = { ...before.awards, teams: [{ ...team, people: [] }] };
    expect(aikuthonProblem({ ...before, awards })).toBe("1등 유자의 팀원을 입력해 주세요.");
    expect(aikuthonProblem(before)).toBeNull();
  });

  it("says which records are deleted with it", () => {
    expect(goesWithAikuthon(stored)).toMatch(/^수상 1팀, 운영진 1명의 기록도/);
    const teams = [{ key: "team-1", people: [] }];
    expect(goesWithAikuthon(stored, { applications: [], teams, reveal: "contest_day" })).toMatch(
      / 팀 1개도 함께 삭제됩니다\.$/,
    );
    expect(goesWithAikuthon({ ...stored, awards: [], organizers: [] })).toBe(
      "수상팀과 운영진 기록이 없는 대회입니다.",
    );
  });
});
