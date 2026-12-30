"use server";

import { parseInput, Reply, runAction } from "@/lib/actions/run-action";
import { type Account, AccountRepository } from "@/lib/auth/accounts";
import { Anyone, Caller, SignedInAccount, tokenIn } from "@/lib/auth/callers";
import { Membership, type SignupAnswer, type SignupOutcome } from "@/lib/auth/membership";
import { identitySchema, linkAccountSchema, passwordSignupSchema } from "@/lib/auth/schemas";
import type { ActionResult } from "@/lib/result";

/**
 * A member adding a sign-in method: they prove both sides by holding a valid session for
 * the verified account and for the new one at the same moment.
 */
class HolderOfBoth extends Caller<{ verified: Account; added: Account }> {
  protected override readonly refusal = "로그인이 만료되었습니다. 다시 시도해 주세요.";

  constructor(private readonly tokens: unknown) {
    super();
  }

  protected async recognise() {
    const { memberToken, accountToken } = parseInput(linkAccountSchema, this.tokens);
    const accounts = new AccountRepository();
    const [verified, added] = await Promise.all([
      accounts.ofToken(memberToken),
      accounts.ofToken(accountToken),
    ]);
    return verified && added && { verified, added };
  }
}

const reply = ({ message, outcome }: SignupAnswer) => new Reply(message, outcome);

/** Links the signed-in visitor to the roster member they show themselves to be. */
export async function registerMember(input: unknown): Promise<ActionResult<SignupOutcome>> {
  return runAction(
    { by: new SignedInAccount(tokenIn(input)), log: "member sign-up" },
    async (account) =>
      reply(await new Membership().register(account, parseInput(identitySchema, input))),
  );
}

/** Sign-up with an AIKU ID and password, by someone who has no account yet. */
export async function signUpWithPassword(input: unknown): Promise<ActionResult<SignupOutcome>> {
  return runAction({ by: new Anyone(), log: "member sign-up" }, async () =>
    reply(await new Membership().signUp(parseInput(passwordSignupSchema, input))),
  );
}

/** Adds another sign-in method to a verified member. */
export async function linkAccount(input: unknown): Promise<ActionResult<SignupOutcome>> {
  return runAction(
    { by: new HolderOfBoth(input), log: "member link" },
    async ({ verified, added }) => reply(await new Membership().add(verified, added)),
  );
}

/** Sign-in methods ("google", "github", "email") already linked to the signed-in member. */
export async function getLinkedLogins(accessToken: unknown): Promise<ActionResult<string[]>> {
  return runAction(
    {
      by: new SignedInAccount(accessToken),
      log: "member link",
      failed: "요청을 처리하지 못했습니다.",
    },
    async (account) => {
      const accounts = new AccountRepository();
      const memberId = await accounts.memberOfAccount(account.id);
      return memberId ? accounts.signInMethods(memberId) : [];
    },
  );
}
