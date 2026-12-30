import { beforeEach, describe, expect, it, vi } from "vitest";

import { studentIdDigest } from "@/lib/members/student-id";

import { Membership } from "./membership";

const SECRET = "s".repeat(32);

vi.mock("server-only", () => ({}));
vi.mock("@/lib/env.server", () => ({
  serverEnv: () => ({ MEMBER_VERIFICATION_SECRET: "s".repeat(32) }),
}));

const account = { id: "u1", email: "hong@example.com" };
const claimed = { name: "홍길동", generation: "7기", studentId: "2026000001" };
const NOT_FOUND =
  "학회원 정보에서 찾을 수 없습니다. 입력한 내용을 확인해 다시 제출하거나 운영진에게 문의해 주세요.";

const accounts = {
  memberOfAccount: vi.fn(async (_id: string): Promise<string | null> => null),
  create: vi.fn(async (): Promise<typeof account | null> => account),
  withPassword: vi.fn(async (): Promise<typeof account | null> => null),
  link: vi.fn(async () => {}),
};
const requests = {
  attempts: vi.fn(async () => 0),
  candidates: vi.fn(async (name: string, generation: string) =>
    name === claimed.name && generation === claimed.generation
      ? [
          { id: "namesake", digest: null },
          { id: "m1", digest: studentIdDigest(claimed.studentId, SECRET) },
        ]
      : [],
  ),
  generationId: vi.fn(async (): Promise<string | null> => "g7"),
  failedElsewhere: vi.fn(async () => 0),
  keep: vi.fn(async () => {}),
};
const membership = new Membership(accounts, requests);

beforeEach(() => {
  vi.clearAllMocks();
  accounts.memberOfAccount.mockResolvedValue(null);
  accounts.create.mockResolvedValue(account);
  accounts.withPassword.mockResolvedValue(null);
  requests.attempts.mockResolvedValue(0);
  requests.failedElsewhere.mockResolvedValue(0);
});

describe("register", () => {
  it("links an account whose name, generation and student ID all match", async () => {
    expect(await membership.register(account, claimed)).toEqual({
      outcome: "linked",
      message: "7기 홍길동 학회원으로 확인되었습니다.",
    });
    expect(accounts.link).toHaveBeenCalledWith("u1", "m1");
    expect(requests.keep).not.toHaveBeenCalled();
  });

  it("says the same whichever field was wrong, and keeps the request", async () => {
    for (const wrong of [{ name: "김철수" }, { generation: "8기" }, { studentId: "2026000002" }]) {
      expect(await membership.register(account, { ...claimed, ...wrong })).toEqual({
        outcome: "pending",
        message: NOT_FOUND,
      });
    }
    expect(accounts.link).not.toHaveBeenCalled();
    expect(requests.keep).toHaveBeenCalledTimes(3);
  });

  it("holds even a match when several other accounts failed for the person", async () => {
    requests.failedElsewhere.mockResolvedValue(3);
    expect(await membership.register(account, claimed)).toEqual({
      outcome: "pending",
      message: NOT_FOUND,
    });
    expect(accounts.link).not.toHaveBeenCalled();
  });

  it("counts the attempts, and checks nothing more after five", async () => {
    requests.attempts.mockResolvedValue(4);
    await membership.register(account, { ...claimed, studentId: "2026000002" });
    expect(requests.keep).toHaveBeenCalledWith(account, { name: "홍길동", generationId: "g7" }, 5);
    requests.attempts.mockResolvedValue(5);
    requests.candidates.mockClear();
    await expect(membership.register(account, claimed)).rejects.toThrow(
      "확인 시도 횟수를 초과했습니다. 운영진의 승인을 기다려 주세요.",
    );
    expect(requests.candidates).not.toHaveBeenCalled();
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
    expect(requests.keep).toHaveBeenCalledOnce();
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
    await expect(membership.add(account, added)).rejects.toThrow("이미 다른 회원에게");
    expect(accounts.link).not.toHaveBeenCalled();
  });
});
