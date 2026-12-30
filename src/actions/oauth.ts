"use server";

import { z } from "zod";

import { parseInput, runAction } from "@/lib/actions/run-action";
import { Approvals, Approver, type DeviceRequest } from "@/lib/oauth/approvals";
import type { ActionResult } from "@/lib/result";

// What /cli and /oauth/authorize do for the signed-in member. The member comes
// from their access token, never from the request; only a roster member can
// approve, and the database checks that again.

const FAILED = "처리하지 못했습니다. 잠시 후 다시 시도해 주세요.";

const ask = (accessToken: unknown, what: string) => ({
  by: new Approver(accessToken),
  log: `oauth ${what}`,
  failed: FAILED,
});

/** The device waiting for the code the member typed on /cli. */
export async function showDeviceCode(
  accessToken: unknown,
  typed: unknown,
): Promise<ActionResult<DeviceRequest>> {
  return runAction(ask(accessToken, "device show"), ({ id }) =>
    new Approvals(id).device(String(typed ?? "")),
  );
}

/** The member's answer to a device on /cli: 연결 or 거절. */
export async function decideDeviceCode(
  accessToken: unknown,
  typed: unknown,
  approve: unknown,
): Promise<ActionResult> {
  return runAction(ask(accessToken, "device decide"), async ({ id }) => {
    await new Approvals(id).decide(String(typed ?? ""), approve === true);
    return undefined;
  });
}

/** 허용 on /oauth/authorize: where to send the browser, with an authorization code for the client. */
export async function approveAuthorization(
  accessToken: unknown,
  params: unknown,
): Promise<ActionResult<{ redirectTo: string }>> {
  return runAction(ask(accessToken, "authorize"), async ({ id }) => ({
    redirectTo: await new Approvals(id).authorize(
      parseInput(z.record(z.string(), z.string()), params, FAILED),
    ),
  }));
}
