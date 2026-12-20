"use server";

import { z } from "zod";

import type { ActionResult } from "@/lib/actions/result";
import { currentOrigin, mcpResource } from "@/lib/oauth/settings";
import { checkAuthorizeRequest } from "@/lib/oauth/authorize";
import { newToken, normalizeUserCode, sha256Hex } from "@/lib/oauth/codes";
import { OAuthBusyError, OAuthNotMemberError } from "@/lib/oauth/endpoints";
import { redirectWith } from "@/lib/oauth/redirect";
import { oauthStore } from "@/lib/oauth/store";
import { signedInMember } from "@/lib/members/signed-in";
import { createAdminClient } from "@/lib/supabase/admin-client";

/**
 * What /cli and /oauth/authorize do for the signed-in member. The member comes
 * from their access token, never from the request; only a roster member can
 * approve, and the database checks that again.
 */

const NOT_A_MEMBER = "회원 명단과 연결된 계정만 연결을 허용할 수 있습니다.";
const WRONG_CODE = "코드가 맞지 않거나 시간이 지났습니다. 터미널에 나온 코드를 다시 확인해 주세요.";
const TOO_MANY = "코드를 여러 번 잘못 넣었습니다. 10분쯤 뒤에 다시 시도해 주세요.";
const FAILED = "처리하지 못했습니다. 잠시 후 다시 시도해 주세요.";

async function memberOf(accessToken: unknown) {
  const db = createAdminClient();
  return signedInMember(db, String(accessToken ?? ""));
}

function refusal(error: unknown, where: string): ActionResult<never> {
  if (error instanceof OAuthBusyError) return { ok: false, message: TOO_MANY };
  if (error instanceof OAuthNotMemberError) return { ok: false, message: NOT_A_MEMBER };
  console.error(`[oauth ${where}]`, error);
  return { ok: false, message: FAILED };
}

export type DeviceRequest = { userCode: string; clientName: string; deviceName: string | null };

/** The device waiting for the code the member typed on /cli. */
export async function showDeviceCode(
  accessToken: unknown,
  typed: unknown,
): Promise<ActionResult<DeviceRequest>> {
  try {
    const memberId = await memberOf(accessToken);
    if (!memberId) return { ok: false, message: NOT_A_MEMBER };
    const userCode = normalizeUserCode(String(typed ?? ""));
    if (!userCode) return { ok: false, message: WRONG_CODE };
    const shown = await oauthStore().deviceShow(memberId, sha256Hex(userCode));
    if (!shown) return { ok: false, message: WRONG_CODE };
    return { ok: true, message: "", data: { userCode, ...shown } };
  } catch (error) {
    return refusal(error, "device show");
  }
}

/** The member's answer to a device on /cli: 연결 or 거절. */
export async function decideDeviceCode(
  accessToken: unknown,
  typed: unknown,
  approve: unknown,
): Promise<ActionResult> {
  try {
    const memberId = await memberOf(accessToken);
    if (!memberId) return { ok: false, message: NOT_A_MEMBER };
    const userCode = normalizeUserCode(String(typed ?? ""));
    const decided =
      userCode !== null &&
      (await oauthStore().deviceDecide(memberId, sha256Hex(userCode), approve === true));
    return decided
      ? { ok: true, message: "", data: undefined }
      : {
          ok: false,
          message:
            "시간이 지났거나 이미 답한 코드입니다. 터미널에서 aiku login을 다시 실행해 주세요.",
        };
  } catch (error) {
    return refusal(error, "device decide");
  }
}

const paramsSchema = z.record(z.string(), z.string());

/**
 * 허용 on /oauth/authorize: an authorization code for the client, and the
 * address to send the browser to. The request is judged again here, as the page did.
 */
export async function approveAuthorization(
  accessToken: unknown,
  params: unknown,
): Promise<ActionResult<{ redirectTo: string }>> {
  try {
    const memberId = await memberOf(accessToken);
    if (!memberId) return { ok: false, message: NOT_A_MEMBER };
    const parsed = paramsSchema.safeParse(params);
    if (!parsed.success) return { ok: false, message: FAILED };
    const store = oauthStore();
    const checked = await checkAuthorizeRequest(parsed.data, (id) => store.client(id), {
      origin: await currentOrigin(),
      mcpResource: mcpResource(),
    });
    if (checked.kind === "error") return { ok: false, message: checked.message };
    if (checked.kind === "redirect")
      return { ok: true, message: "", data: { redirectTo: checked.to } };
    const { request } = checked;
    const code = newToken();
    await store.createCode({
      codeHash: sha256Hex(code),
      clientId: request.clientId,
      memberId,
      redirectUri: request.redirectUri,
      codeChallenge: request.codeChallenge,
      resource: request.resource,
    });
    return {
      ok: true,
      message: "",
      data: {
        redirectTo: redirectWith(request.redirectUri, { code, state: request.state ?? undefined }),
      },
    };
  } catch (error) {
    return refusal(error, "authorize");
  }
}
