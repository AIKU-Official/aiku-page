import "server-only";

import { timingSafeEqual } from "node:crypto";

import { AccessRepository } from "@/lib/access/repository";
import { mayRecruit } from "@/lib/access/rights";
import { serverEnv } from "@/lib/env.server";
import { studentIdDigest } from "@/lib/members/student-id";
import { ActionError } from "@/lib/result";

import { type Account, AccountRepository } from "./accounts";
import type { Identity, PasswordSignup } from "./schemas";
import { type Claim, SignupRepository } from "./signup-repository";

/** Sign-up is closed for an account after this many failed verifications. */
const MAX_SIGNUP_ATTEMPTS = 5;

/** With this many other accounts already failing for one person, even a match waits for an admin. */
const MAX_FAILED_ACCOUNTS_PER_PERSON = 3;

/** The same with this many accounts failing in a day, whomever they claim to be. */
const MAX_FAILED_ACCOUNTS_PER_DAY = 20;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Whether the account now belongs to a roster member, or waits for an admin. */
export type SignupOutcome = "linked" | "pending";
export type SignupAnswer = { outcome: SignupOutcome; message: string };

const samePerson = (a: Claim, b: Claim) => a.name === b.name && a.generationId === b.generationId;

const sameDigest = (a: string, b: string) =>
  a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

function verificationSecret(): string {
  const secret = serverEnv().MEMBER_VERIFICATION_SECRET;
  if (secret) return secret;
  // A deployment problem, not something the visitor can fix by retrying.
  console.error("[member sign-up] MEMBER_VERIFICATION_SECRET is not set.");
  throw new ActionError("회원 등록이 아직 준비되지 않았습니다. 운영자에게 문의해 주세요.");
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
      "memberOfAccount" | "hasAccount" | "create" | "withPassword" | "link"
    > = new AccountRepository(),
    private readonly requests: Pick<
      SignupRepository,
      "of" | "candidates" | "generationId" | "claimedElsewhere" | "openedSince" | "count"
    > = new SignupRepository(),
    private readonly access: Pick<AccessRepository, "levelOf"> = new AccessRepository(),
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
      throw new ActionError("이 계정은 이미 다른 학회원에게 연결되어 있습니다.");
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
    const before = await this.requests.of(account.id);
    const attempts = before?.attempts ?? 0;
    if (attempts >= MAX_SIGNUP_ATTEMPTS) {
      throw new ActionError("확인 시도 횟수를 초과했습니다. 운영자의 승인을 기다려 주세요.");
    }

    // The first member an account has claimed to be stays on its request, as does that it
    // tried them, however it goes on; a name that is nobody's was only a slip.
    const claim: Claim = { name, generationId: await this.requests.generationId(generation) };
    const changed =
      before !== null &&
      !samePerson(before, claim) &&
      (await this.requests.candidates(before)).length > 0;

    // Counted before anything is compared, so checks sent at once cannot outrun the limit.
    if (!(await this.requests.count(account, changed ? before : claim, attempts))) {
      throw new ActionError("이미 확인이 진행 중입니다. 잠시 후 다시 시도해 주세요.");
    }

    const digest = studentIdDigest(studentId, secret);
    const match = (await this.requests.candidates(claim)).find((member) =>
      Boolean(digest && member.digest && sameDigest(member.digest, digest)),
    );
    if (match && !changed && !(await this.needsReview(account, claim, match.id))) {
      await this.accounts.link(account.id, match.id);
      return { outcome: "linked", message: `${generation} ${name} 학회원으로 확인되었습니다.` };
    }
    return {
      outcome: "pending",
      // The same reply whether the details were wrong or held for review.
      message:
        "학회원 정보에서 찾을 수 없습니다. 입력한 내용을 확인해 다시 제출하거나, 이미 가입한 경우 기존 방법으로 로그인해 주세요. 계속되면 운영자에게 문의해 주세요.",
    };
  }

  /**
   * Whether a match waits for an admin all the same. Accounts are free to create, so the
   * limit on each alone would let someone guess a student ID across many of them. And
   * whoever has a right of a generation's term or the root's, and a way to sign in already,
   * is not given another for a student ID alone; they add one from their profile (`add`).
   */
  private async needsReview(account: Account, claim: Claim, memberId: string): Promise<boolean> {
    const [elsewhere, today, hasAccount, level] = await Promise.all([
      this.requests.claimedElsewhere(account.id, claim),
      this.requests.openedSince(account.id, new Date(Date.now() - DAY_MS)),
      this.accounts.hasAccount(memberId),
      this.access.levelOf(memberId),
    ]);
    return (
      elsewhere >= MAX_FAILED_ACCOUNTS_PER_PERSON ||
      today >= MAX_FAILED_ACCOUNTS_PER_DAY ||
      (hasAccount && mayRecruit(level))
    );
  }
}
