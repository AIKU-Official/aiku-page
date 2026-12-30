import "server-only";

import { AccessRepository } from "@/lib/access/repository";
import { isInsider } from "@/lib/access/rights";
import { ActionError } from "@/lib/result";

import { type Account, AccountRepository } from "./accounts";
import { type AdminSession, getAdminSession, renewFilePass } from "./session";

/**
 * Who may call a Server Action. Actions are public endpoints, so each names the caller it
 * answers, and what it does runs only for the one `identify` made sure of:
 *
 *   Anyone                 a visitor
 *   SignedInAccount        an account that signed in, whether or not it is a member's yet
 *   SignedInMember         a member of the roster, by their access token
 *     └ Insider            whoever the members' side is open to (일반 or above)
 *   Admin                  루트 or 회장단, by the admin session
 *     └ Root               루트 alone
 *
 * A domain that says no in its own words extends the one it needs with its `refusal`.
 */
export abstract class Caller<Viewer> {
  /** What someone else is told. */
  protected readonly refusal: string = "로그인이 필요합니다. 다시 로그인해 주세요.";

  /** Who is calling, or null when they are not who this is for. */
  protected abstract recognise(): Promise<Viewer | null>;

  /** Who is calling; refused (ActionError) when they are not who this is for. */
  async identify(): Promise<Viewer> {
    const viewer = await this.recognise();
    if (viewer === null) throw new ActionError(this.refusal);
    return viewer;
  }
}

/** A visitor: whatever is answered is public. */
export class Anyone extends Caller<true> {
  protected async recognise(): Promise<true> {
    return true;
  }
}

/** The access token a form sends beside its fields; the caller made of it says what is wrong with it. */
export const tokenIn = (input: unknown): unknown =>
  (input as { accessToken?: unknown } | null | undefined)?.accessToken;

/** The account behind an access token, for those who have yet to show which member they are. */
export class SignedInAccount extends Caller<Account> {
  protected override readonly refusal: string = "로그인이 만료되었습니다. 다시 로그인해 주세요.";

  constructor(private readonly accessToken: unknown) {
    super();
  }

  protected recognise(): Promise<Account | null> {
    return new AccountRepository().ofToken(String(this.accessToken ?? ""));
  }
}

/**
 * The roster member behind an access token. This lookup is what stops one member from
 * reading or changing another's private records: the member never comes from the request.
 * The answer also carries the member's file pass, so the pictures and slides it names
 * open at once.
 */
export class SignedInMember<Viewer extends { id: string } = { id: string }> extends Caller<Viewer> {
  constructor(private readonly accessToken: unknown) {
    super();
  }

  protected async recognise(): Promise<Viewer | null> {
    const id = await new AccountRepository().memberOf(String(this.accessToken ?? ""));
    if (!id) return null;
    await renewFilePass(id);
    return this.admit(id);
  }

  /** What is known of the member, or null when they are not let in after all. */
  protected async admit(id: string): Promise<Viewer | null> {
    return { id } as Viewer;
  }
}

/** A member whose right opens the members' side, the Dashboard and projects, with their roster name. */
export class Insider extends SignedInMember<{ id: string; name: string; grade: string }> {
  protected override readonly refusal: string = "일반 권한 이상의 학회원만 이용할 수 있습니다.";

  protected override async admit(id: string) {
    const [level, member] = await Promise.all([
      new AccessRepository().levelOf(id),
      new AccountRepository().rosterEntry(id),
    ]);
    return isInsider(level) ? member : null;
  }
}

/** An admin of the site, by the session their sign-in set. */
export class Admin extends Caller<AdminSession> {
  protected override readonly refusal: string = "로그인이 필요합니다.";

  protected recognise(): Promise<AdminSession | null> {
    return getAdminSession();
  }
}

/** The root: whoever reads or writes the database's tables as they are. */
export class Root extends Admin {
  override async identify(): Promise<AdminSession> {
    const session = await super.identify();
    if (!session.root) throw new ActionError("루트 권한이 있는 학회원만 할 수 있습니다.");
    return session;
  }
}
