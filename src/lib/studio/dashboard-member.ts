import "server-only";

import { Insider } from "@/lib/auth/callers";

/** Whom the Dashboard answers: a member whose right opens the members' side. */
export class DashboardMember extends Insider {
  protected override readonly refusal: string =
    "AIKU Dashboard는 주니어, 시니어, 활동 OB만 볼 수 있습니다.";
}
