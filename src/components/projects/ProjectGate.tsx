"use client";

import type { ReactNode } from "react";

import { MemberGate, type GateMember } from "@/components/auth/MemberGate";
import type { ActionResult } from "@/lib/actions/result";

/** MemberGate for projects: every member of the roster, OB included, and no one else. */
export function ProjectGate<T>(props: {
  load: (accessToken: string) => Promise<ActionResult<T>>;
  keepAs: string;
  frame?: (inPlace: ReactNode) => ReactNode;
  children: (data: T, member: GateMember, reload: () => Promise<void>) => ReactNode;
}) {
  return (
    <MemberGate
      {...props}
      loading="프로젝트를 불러오는 중입니다…"
      signedOut="프로젝트는 로그인한 학회원만 볼 수 있습니다."
      refused={{
        text: "학회원으로 확인된 계정만 프로젝트를 볼 수 있습니다.",
        action: { href: "/login", label: "학회원 확인하기" },
      }}
    />
  );
}
