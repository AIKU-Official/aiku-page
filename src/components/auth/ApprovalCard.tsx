"use client";

import clsx from "clsx";
import type { ReactNode } from "react";

import { RegisterNotice } from "@/components/auth/RegisterNotice";
import { ErrorNotice } from "@/components/ui/ErrorNotice";
import { Loading } from "@/components/ui/Loading";
import { Notice, noticeCardClassName } from "@/components/ui/Notice";
import { useMemberAccount } from "@/lib/auth/member";
import type { MemberAccount } from "@/lib/auth/member-account";
import { loginHref } from "@/lib/auth/return-to";

type Member = NonNullable<MemberAccount["member"]>;

/**
 * Lets only a signed-in roster member through to an approval (/cli,
 * /oauth/authorize). A signed-out visitor is sent to sign in and brought back
 * to `returnPath`; an account not yet on the roster is sent to sign-up, and
 * a member with the 외부 right is told that it does not go that far.
 */
export function ApproverGate({
  returnPath,
  what,
  children,
}: {
  returnPath: string;
  /** What is being approved, ending a sentence: "터미널을 연결하려면". */
  what: string;
  children: (member: Member) => ReactNode;
}) {
  const account = useMemberAccount({ eager: true });
  if (account === undefined) {
    return <Loading className="text-center">계정을 확인 중입니다…</Loading>;
  }
  if (account === null) {
    return (
      <Notice action={{ href: loginHref(returnPath), label: "로그인" }}>
        {`${what} 먼저 AIKU 계정으로 로그인해야 합니다. 로그인하면 이 페이지로 돌아옵니다.`}
      </Notice>
    );
  }
  if (!account.member) {
    return (
      <RegisterNotice pending={account.pending}>
        학회원으로 확인된 계정만 연결을 허용할 수 있습니다.
      </RegisterNotice>
    );
  }
  if (!account.member.insider) {
    return (
      <Notice action={{ href: "/", label: "홈으로 이동" }}>
        일반 권한 이상의 학회원만 연결을 허용할 수 있습니다.
      </Notice>
    );
  }
  return children(account.member);
}

/**
 * The card an approval is made in: a question, what is being connected as
 * label–value rows, an error if the last press failed, and the buttons.
 */
export function ApprovalCard({
  title,
  lead,
  rows = [],
  note,
  error,
  actions,
}: {
  title: string;
  lead?: ReactNode;
  rows?: [label: string, value: ReactNode][];
  note?: ReactNode;
  error?: string | null;
  actions?: ReactNode;
}) {
  return (
    <div className={clsx(noticeCardClassName, "gap-5")}>
      <div>
        <h2 className="text-subheading text-ink">{title}</h2>
        {lead ? <p className="mt-1.5 text-small text-muted">{lead}</p> : null}
      </div>
      {rows.length ? (
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-5 gap-y-2.5 rounded-control border border-line bg-surface-soft px-4 py-3.5 text-small">
          {rows.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-muted">{label}</dt>
              <dd className="font-semibold break-words text-ink">{value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {note ? <p className="text-small text-muted">{note}</p> : null}
      {error ? <ErrorNotice>{error}</ErrorNotice> : null}
      {actions ? <div className="flex flex-wrap gap-2 max-sm:grid">{actions}</div> : null}
    </div>
  );
}
