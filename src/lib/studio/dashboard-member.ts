import "server-only";

import { Insider } from "@/lib/auth/callers";

/** Whom the Dashboard answers: a member whose right opens the members' side. */
export class DashboardMember extends Insider {
  protected override readonly refusal: string =
    "AIKU Dashboard는 일반 권한 이상의 학회원만 이용할 수 있습니다.";
}
