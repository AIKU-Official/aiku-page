"use client";

import type { ReactNode } from "react";

import { type GateMember, MemberGate } from "@/components/auth/MemberGate";
import type { ActionResult } from "@/lib/actions/result";

/** MemberGate for the Dashboard's pages: members who may use it (주니어, 시니어, 활동 OB). */
export function StudioGate<T>(props: {
  load: (accessToken: string) => Promise<ActionResult<T>>;
  /** "Dashboard를 불러오는 중입니다…" */
  loading: string;
  children: (data: T, member: GateMember, reload: () => Promise<void>) => ReactNode;
}) {
  return (
    <MemberGate
      {...props}
      allows={(member) => member.studio}
      signedOut="AIKU Dashboard는 로그인한 학회원을 위한 공간입니다."
      refused={{
        text: "AIKU Dashboard는 주니어, 시니어, 활동 OB 학회원만 이용할 수 있습니다.",
        action: { href: "/", label: "홈으로 가기" },
      }}
    />
  );
}
