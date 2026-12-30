import "server-only";

import { SignedInMember } from "@/lib/auth/callers";
import { ActionError } from "@/lib/result";

import { checkAuthorizeRequest } from "./authorize";
import { newToken, normalizeUserCode, sha256Hex } from "./codes";
import { redirectWith } from "./redirect";
import { OAuthRepository } from "./repository";
import { currentOrigin, mcpResource } from "./settings";
import { OAuthBusyError, OAuthNotMemberError, type OAuthStore, type WaitingDevice } from "./store";

const NOT_A_MEMBER = "일반 권한 이상의 학회원만 연결을 허용할 수 있습니다.";
const WRONG_CODE =
  "코드가 일치하지 않거나 만료되었습니다. 터미널에 표시된 코드를 다시 확인해 주세요.";
const TOO_MANY = "코드를 여러 번 잘못 입력했습니다. 약 10분 후에 다시 시도해 주세요.";

/** A device waiting for a member's answer, with its code as it is written. */
export type DeviceRequest = WaitingDevice & { userCode: string };

/** Who may let a terminal or an app work as them: a member, whose right the database checks again. */
export class Approver extends SignedInMember {
  protected override readonly refusal = NOT_A_MEMBER;
}

/** The database's refusal of an approval, in the words of the pages that ask for one. */
async function inWords<T>(answer: Promise<T>): Promise<T> {
  try {
    return await answer;
  } catch (error) {
    if (error instanceof OAuthBusyError) throw new ActionError(TOO_MANY);
    if (error instanceof OAuthNotMemberError) throw new ActionError(NOT_A_MEMBER);
    throw error;
  }
}

/** What waits for a member's approval on /cli and /oauth/authorize, and their answer to it. */
export class Approvals {
  constructor(
    private readonly memberId: string,
    private readonly store: OAuthStore = new OAuthRepository(),
  ) {}

  /** The device waiting for the code the member typed. */
  async device(typed: string): Promise<DeviceRequest> {
    const userCode = normalizeUserCode(typed);
    if (!userCode) throw new ActionError(WRONG_CODE);
    const waiting = await inWords(this.store.deviceShow(this.memberId, sha256Hex(userCode)));
    if (!waiting) throw new ActionError(WRONG_CODE);
    return { userCode, ...waiting };
  }

  /** The member's answer to a device. */
  async decide(typed: string, approve: boolean): Promise<void> {
    const userCode = normalizeUserCode(typed);
    const decided =
      userCode !== null &&
      (await inWords(this.store.deviceDecide(this.memberId, sha256Hex(userCode), approve)));
    if (!decided) {
      throw new ActionError(
        "만료되었거나 이미 처리된 코드입니다. 터미널에서 다시 로그인해 주세요.",
      );
    }
  }

  /**
   * An authorization code for the app that asked, as the address to send the browser to.
   * The request is judged again here, as the page did.
   */
  async authorize(params: Record<string, string>): Promise<string> {
    const checked = await checkAuthorizeRequest(params, (id) => this.store.client(id), {
      origin: await currentOrigin(),
      mcpResource: mcpResource(),
    });
    if (checked.kind === "error") throw new ActionError(checked.message);
    if (checked.kind === "redirect") return checked.to;
    const { clientId, redirectUri, codeChallenge, resource, state } = checked.request;
    const code = newToken();
    await inWords(
      this.store.createCode({
        codeHash: sha256Hex(code),
        clientId,
        memberId: this.memberId,
        redirectUri,
        codeChallenge,
        resource,
      }),
    );
    return redirectWith(redirectUri, { code, state: state ?? undefined });
  }
}
