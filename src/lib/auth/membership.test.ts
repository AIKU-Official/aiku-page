import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AccessLevel } from "@/lib/access/rights";
import { studentIdDigest } from "@/lib/members/student-id";

import { Membership } from "./membership";
import type { Claim, SignupRequest } from "./signup-repository";

const SECRET = "s".repeat(32);

vi.mock("server-only", () => ({}));
vi.mock("@/lib/env.server", () => ({
  serverEnv: () => ({ MEMBER_VERIFICATION_SECRET: "s".repeat(32) }),
}));

const account = { id: "u1", email: "hong@example.com" };
const claimed = { name: "홍길동", generation: "7기", studentId: "2026000001" };
const NOT_FOUND =
  "학회원 정보에서 찾을 수 없습니다. 입력한 내용을 확인해 다시 제출하거나, 이미 가입한 경우 기존 방법으로 로그인해 주세요. 계속되면 운영자에게 문의해 주세요.";

const accounts = {
  memberOfAccount: vi.fn(async (_id: string): Promise<string | null> => null),
  hasAccount: vi.fn(async () => false),
  create: vi.fn(async (): Promise<typeof account | null> => account),
  withPassword: vi.fn(async (): Promise<typeof account | null> => null),
  link: vi.fn(async () => {}),
};
const ROSTER = [
  { id: "namesake", name: "홍길동", generationId: "g7", digest: null },
  { id: "m1", name: "홍길동", generationId: "g7", digest: studentIdDigest("2026000001", SECRET) },
  { id: "m2", name: "김철수", generationId: "g7", digest: studentIdDigest("2026000009", SECRET) },
];
/** The requests kept, by account, as the table keeps them. */
let kept: Map<string, SignupRequest>;
const requests = {
  of: vi.fn(async (id: string) => kept.get(id) ?? null),
  candidates: vi.fn(async (claim: Claim) =>
    ROSTER.filter((m) => m.name === claim.name && m.generationId === claim.generationId),
  ),
  generationId: vi.fn(async (name: string): Promise<string | null> =>
    ["7기", "8기"].includes(name) ? `g${name[0]}` : null,
  ),
  claimedElsewhere: vi.fn(
    async (id: string, claim: Claim) =>
      [...kept].filter(
        ([other, r]) =>
          other !== id && r.name === claim.name && r.generationId === claim.generationId,
      ).length,
  ),
  openedSince: vi.fn(async (id: string) => [...kept.keys()].filter((other) => other !== id).length),
  count: vi.fn(async ({ id }: { id: string }, claim: Claim, attempts: number) => {
    if ((kept.get(id)?.attempts ?? 0) !== attempts) return false;
    kept.set(id, { ...claim, attempts: attempts + 1 });
    return true;
  }),
};
const access = { levelOf: vi.fn(async (): Promise<AccessLevel | null> => "general") };
const membership = new Membership(accounts, requests, access);

beforeEach(() => {
  vi.clearAllMocks();
  kept = new Map();
  accounts.memberOfAccount.mockResolvedValue(null);
  accounts.hasAccount.mockResolvedValue(false);
  accounts.create.mockResolvedValue(account);
  accounts.withPassword.mockResolvedValue(null);
  access.levelOf.mockResolvedValue("general");
});

describe("register", () => {
  const wrong = { ...claimed, studentId: "2026000002" };
  const pending = { outcome: "pending", message: NOT_FOUND };

  it("links an account whose name, generation and student ID all match", async () => {
    expect(await membership.register(account, claimed)).toEqual({
      outcome: "linked",
      message: "7기 홍길동 학회원으로 확인되었습니다.",
    });
    expect(accounts.link).toHaveBeenCalledWith("u1", "m1");
  });

  it("says the same whichever field was wrong, and keeps the request", async () => {
    for (const field of [{ name: "이영희" }, { generation: "8기" }, { studentId: "2026000002" }]) {
      expect(await membership.register(account, { ...claimed, ...field })).toEqual(pending);
    }
    expect(accounts.link).not.toHaveBeenCalled();
    expect(kept.get("u1")).toEqual({ name: "홍길동", generationId: "g7", attempts: 3 });
  });

  it("links whoever corrects a slip: a name or a generation that was nobody's", async () => {
    await membership.register(account, { ...claimed, name: "홍길둥" });
    await membership.register(account, { ...claimed, generation: "8기" });
    expect((await membership.register(account, claimed)).outcome).toBe("linked");
  });

  it("keeps whom an account tried first, and links it to nobody else", async () => {
    await membership.register(account, wrong);
    const other = { name: "김철수", generation: "7기", studentId: "2026000009" };
    expect(await membership.register(account, other)).toEqual(pending);
    // Not by naming someone, or no one, in between either.
    await membership.register(account, { ...claimed, name: "아무개" });
    expect(kept.get("u1")).toEqual({ name: "홍길동", generationId: "g7", attempts: 3 });
    expect(accounts.link).not.toHaveBeenCalled();
  });

  it("holds even a match when several other accounts failed for the person", async () => {
    for (const id of ["a", "b", "c"]) await membership.register({ id, email: null }, wrong);
    expect(await membership.register(account, claimed)).toEqual(pending);
    expect(accounts.link).not.toHaveBeenCalled();
  });

  it("holds every match on a day when many accounts fail, whomever they name", async () => {
    requests.openedSince.mockResolvedValueOnce(19);
    expect((await membership.register(account, claimed)).outcome).toBe("linked");
    requests.openedSince.mockResolvedValueOnce(20);
    expect(await membership.register({ id: "u2", email: null }, claimed)).toEqual(pending);
  });

  it("gives an officer who can sign in no second way for a student ID alone", async () => {
    access.levelOf.mockResolvedValue("presidency");
    accounts.hasAccount.mockResolvedValue(true);
    expect(await membership.register(account, claimed)).toEqual(pending);
    // The first way is given; and any other member may add one so.
    accounts.hasAccount.mockResolvedValue(false);
    expect((await membership.register({ id: "u2", email: null }, claimed)).outcome).toBe("linked");
    accounts.hasAccount.mockResolvedValue(true);
    access.levelOf.mockResolvedValue("general");
    expect((await membership.register({ id: "u3", email: null }, claimed)).outcome).toBe("linked");
  });

  it("checks nothing more after five attempts", async () => {
    for (let n = 0; n < 5; n++) await membership.register(account, wrong);
    requests.candidates.mockClear();
    await expect(membership.register(account, claimed)).rejects.toThrow(
      "확인 시도 횟수를 초과했습니다. 운영자의 승인을 기다려 주세요.",
    );
    expect(requests.candidates).not.toHaveBeenCalled();
  });

  it("lets one of many checks sent at once go on", async () => {
    const answers = await Promise.allSettled(
      Array.from({ length: 50 }, (_, n) =>
        membership.register(account, { ...claimed, studentId: `20260000${10 + n}` }),
      ),
    );
    expect(answers.filter((answer) => answer.status === "fulfilled")).toHaveLength(1);
    expect(kept.get("u1")?.attempts).toBe(1);
  });
});

describe("signUp", () => {
  const signup = { loginId: "hong", password: "12345678", ...claimed };

  it("goes on with one's own unverified account, and calls any other ID taken", async () => {
    accounts.create.mockResolvedValue(null);
    await expect(membership.signUp(signup)).rejects.toThrow("이미 사용 중인 아이디입니다.");
    accounts.withPassword.mockResolvedValue(account);
    expect((await membership.signUp(signup)).outcome).toBe("linked");
    // An account that is a member's already is not signed up again.
    accounts.memberOfAccount.mockResolvedValue("m1");
    await expect(membership.signUp(signup)).rejects.toThrow("이미 사용 중인 아이디입니다.");
  });

  it("refuses details that do not match, as nobody is signed in yet", async () => {
    await expect(membership.signUp({ ...signup, generation: "8기" })).rejects.toThrow(NOT_FOUND);
    expect(requests.count).toHaveBeenCalledOnce();
  });
});

describe("add", () => {
  const added = { id: "u2", email: null };
  const linkedTo = (links: Record<string, string>) =>
    accounts.memberOfAccount.mockImplementation(async (id) => links[id] ?? null);

  it("links the new account to the member of the verified one", async () => {
    linkedTo({ u1: "m1" });
    expect((await membership.add(account, added)).outcome).toBe("linked");
    expect(accounts.link).toHaveBeenCalledWith("u2", "m1");
  });

  it("takes neither an unverified account nor another member's", async () => {
    linkedTo({});
    await expect(membership.add(account, added)).rejects.toThrow("학회원으로 확인된 계정에서만");
    linkedTo({ u1: "m1", u2: "m2" });
    await expect(membership.add(account, added)).rejects.toThrow("이미 다른 학회원에게");
    expect(accounts.link).not.toHaveBeenCalled();
  });
});
