import "server-only";

import { timingSafeEqual } from "node:crypto";

import { serverEnv } from "@/lib/env.server";
import { studentIdDigest } from "@/lib/members/student-id";
import { ActionError } from "@/lib/result";

import { type Account, AccountRepository } from "./accounts";
import type { Identity, PasswordSignup } from "./schemas";
import { SignupRepository } from "./signup-repository";

/** Sign-up is closed for an account after this many failed verifications. */
const MAX_SIGNUP_ATTEMPTS = 5;

/** With this many other accounts already failing for one person, even a match waits for an admin. */
const MAX_FAILED_ACCOUNTS_PER_PERSON = 3;

/** Whether the account now belongs to a roster member, or waits for an admin. */
export type SignupOutcome = "linked" | "pending";
export type SignupAnswer = { outcome: SignupOutcome; message: string };

const sameDigest = (a: string, b: string) =>
  a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

function verificationSecret(): string {
  const secret = serverEnv().MEMBER_VERIFICATION_SECRET;
  if (secret) return secret;
  // A deployment problem, not something the visitor can fix by retrying.
  console.error("[member sign-up] MEMBER_VERIFICATION_SECRET is not set.");
  throw new ActionError("회원 등록이 아직 준비되지 않았습니다. 운영진에게 문의해 주세요.");
}

/**
 * How accounts come to belong to roster members. Name, generation and student ID must all
 * match; otherwise the request is kept for an admin to review. The reply never says which
 * field was wrong.
 */
export class Membership {
  constructor(
    private readonly accounts: Pick<
      AccountRepository,
      "memberOfAccount" | "create" | "withPassword" | "link"
    > = new AccountRepository(),
    private readonly requests: Pick<
      SignupRepository,
      "attempts" | "candidates" | "generationId" | "failedElsewhere" | "keep"
    > = new SignupRepository(),
  ) {}

  /** Checks who a signed-in visitor says they are, and links their account on a full match. */
  async register(account: Account, claimed: Identity): Promise<SignupAnswer> {
    return this.verify(account, claimed, verificationSecret());
  }

  /**
   * Sign-up with an AIKU ID and password, checked against the roster in the same
   * step. The visitor is only signed in once the check passes. A failed attempt
   * leaves an unverified account behind so that attempts stay counted and the
   * request reaches the admin queue; submitting again with the same ID and
   * password continues that attempt.
   */
  async signUp({ loginId, password, ...claimed }: PasswordSignup): Promise<SignupAnswer> {
    const secret = verificationSecret();
    const account =
      (await this.accounts.create(loginId, password, claimed.name)) ??
      (await this.unverified(loginId, password));
    if (!account) throw new ActionError("이미 사용 중인 아이디입니다.");
    const answer = await this.verify(account, claimed, secret);
    // Unlike a first Google / GitHub sign-in, nobody is signed in yet, so a
    // failed check is simply an error on the sign-up form.
    if (answer.outcome === "pending") throw new ActionError(answer.message);
    return answer;
  }

  /**
   * Adds another sign-in method to a verified member without asking for their
   * details again: `verified` is their account, `added` the new one.
   */
  async add(verified: Account, added: Account): Promise<SignupAnswer> {
    const [memberId, existing] = await Promise.all([
      this.accounts.memberOfAccount(verified.id),
      this.accounts.memberOfAccount(added.id),
    ]);
    if (!memberId) {
      throw new ActionError("학회원으로 확인된 계정에서만 로그인 방법을 연결할 수 있습니다.");
    }
    if (existing && existing !== memberId) {
      throw new ActionError("이 계정은 이미 다른 회원에게 연결되어 있습니다.");
    }
    if (!existing) await this.accounts.link(added.id, memberId);
    return { outcome: "linked", message: "로그인 방법을 연결했습니다." };
  }

  /**
   * The account behind an ID whose sign-up has not been verified yet, if the
   * password is right. Lets a visitor correct their details and submit the
   * sign-up form again without being told the ID is taken by their own attempt.
   */
  private async unverified(loginId: string, password: string): Promise<Account | null> {
    const account = await this.accounts.withPassword(loginId, password);
    return account && !(await this.accounts.memberOfAccount(account.id)) ? account : null;
  }

  /**
   * Checks an account's claimed identity against the roster and links it on a
   * full match. The same check serves Google, GitHub and ID / password accounts,
   * so every account of one person ends up on the same roster member.
   */
  private async verify(
    account: Account,
    { name, generation, studentId }: Identity,
    secret: string,
  ): Promise<SignupAnswer> {
    if (await this.accounts.memberOfAccount(account.id)) {
      return { outcome: "linked", message: "이미 회원으로 등록된 계정입니다." };
    }
    const attempts = await this.requests.attempts(account.id);
    if (attempts >= MAX_SIGNUP_ATTEMPTS) {
      throw new ActionError("확인 시도 횟수를 초과했습니다. 운영진의 승인을 기다려 주세요.");
    }

    const digest = studentIdDigest(studentId, secret);
    const match = (await this.requests.candidates(name, generation)).find((member) =>
      Boolean(digest && member.digest && sameDigest(member.digest, digest)),
    );

    // Accounts are free to create, so the per-account attempt limit alone would
    // let someone guess a student ID across many accounts. Once several other
    // accounts have failed for the same person, a match is held for review too.
    // The generation as typed, by key when it is one AIKU has (else none).
    const generationId = await this.requests.generationId(generation);
    const suspicious =
      (await this.requests.failedElsewhere(account.id, name, generationId)) >=
      MAX_FAILED_ACCOUNTS_PER_PERSON;

    if (match && !suspicious) {
      await this.accounts.link(account.id, match.id);
      return { outcome: "linked", message: `${generation} ${name} 학회원으로 확인되었습니다.` };
    }

    await this.requests.keep(account, { name, generationId }, attempts + 1);
    return {
      outcome: "pending",
      // The same reply whether the details were wrong or held for review.
      message:
        "학회원 정보에서 찾을 수 없습니다. 입력한 내용을 확인해 다시 제출하거나 운영진에게 문의해 주세요.",
    };
  }
}
