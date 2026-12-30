"use server";

import { catalog } from "@aiku/core";

import { ActionError } from "@/lib/actions/admin-action";
import type { ActionResult } from "@/lib/actions/result";
import { signedInMember } from "@/lib/members/signed-in";
import { memberRights, runOperation } from "@/lib/ops/agent";
import type { OperationName } from "@/lib/ops/names";
import { plainRefusal } from "@/lib/ops/plain";
import { createAdminClient } from "@/lib/supabase/admin-client";

// How the site's own editors read and write: the operations the aiku command and
// the MCP server run, as the signed-in member. The database checks what the member
// may do and keeps every write in the change history, so a page needs no write of
// its own. The member comes from the access token, never from the request.

const isOperation = (name: unknown): name is OperationName =>
  catalog.some((op) => op.name === name);

export async function runSiteOperation(
  accessToken: unknown,
  name: unknown,
  args: unknown,
): Promise<ActionResult<unknown>> {
  if (!isOperation(name) || typeof args !== "object" || args === null || Array.isArray(args)) {
    return { ok: false, message: "요청이 올바르지 않습니다." };
  }
  try {
    const member = await signedInMember(createAdminClient(), String(accessToken ?? ""));
    if (!member) return { ok: false, message: "로그인이 필요합니다. 다시 로그인해 주세요." };
    return {
      ok: true,
      message: "",
      data: await runOperation(member, name, args as Record<string, unknown>),
    };
  } catch (error) {
    if (error instanceof ActionError) return { ok: false, message: plainRefusal(error.message) };
    console.error("[site operation]", name, error);
    return { ok: false, message: "요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요." };
  }
}

/** What the signed-in member may do, for showing them the site's editors; none when signed out. */
export async function getMyRights(accessToken: unknown): Promise<string[]> {
  const member = await signedInMember(createAdminClient(), String(accessToken ?? ""));
  return member ? memberRights(member) : [];
}
