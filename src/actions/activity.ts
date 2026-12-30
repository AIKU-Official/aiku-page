"use server";

import { parseInput, runAction } from "@/lib/actions/run-action";
import { SignedInMember } from "@/lib/auth/callers";
import { getAdminSession } from "@/lib/auth/session";
import { PointsRepository } from "@/lib/points/repository";
import type { MyActivity } from "@/lib/points/types";
import { ActionError, type ActionResult } from "@/lib/result";
import { idSchema } from "@/lib/validation";

/** Whoever may see a member's attendance and points: that member, and an admin signed in as one. */
class RecordViewer extends SignedInMember {
  protected override readonly refusal = "본인 또는 관리자만 볼 수 있습니다.";

  constructor(
    accessToken: unknown,
    private readonly memberId: unknown,
  ) {
    super(accessToken);
  }

  protected override async admit(id: string) {
    const allowed = id === this.memberId || (await getAdminSession())?.memberId === id;
    return allowed ? { id } : null;
  }
}

/** A member's attendance and points. There is no public variant. */
export async function getActivity(
  accessToken: unknown,
  memberId: unknown,
): Promise<ActionResult<MyActivity>> {
  const ask = {
    by: new RecordViewer(accessToken, memberId),
    log: "activity",
    failed: "기록을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.",
  };
  return runAction(ask, async () => {
    const missing = "회원을 찾을 수 없습니다.";
    const activity = await new PointsRepository().ofMember(parseInput(idSchema, memberId, missing));
    if (!activity) throw new ActionError(missing);
    return activity;
  });
}
