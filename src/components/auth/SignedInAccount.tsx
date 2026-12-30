import { RegisterButton, registerStanding } from "@/components/auth/RegisterNotice";
import { Button, ButtonLink } from "@/components/ui/Button";
import { StatusMessage } from "@/components/ui/StatusMessage";
import type { MemberAccount } from "@/lib/auth/member-account";
import { isAdminPath } from "@/lib/auth/return-to";

import type { SignIn } from "./use-sign-in";

const providerLabels: Record<string, string> = {
  google: "Google",
  github: "GitHub",
  email: "AIKU",
};

/** Whose account is signed in, on the login page: the way on from there, and signing out. */
export function SignedInAccount({
  account,
  next,
  signIn: { status, busy, signOut },
}: {
  account: MemberAccount;
  next?: string;
  signIn: SignIn;
}) {
  return (
    <>
      <div>
        <h2 className="text-subheading">{account.name}</h2>
        <p className="mt-1 text-small text-muted">
          {[account.email ?? account.loginId, account.provider && providerLabels[account.provider]]
            .filter(Boolean)
            .join(" · ")}
          {" 계정으로 로그인되어 있습니다."}
        </p>
      </div>
      {account.member ? (
        <>
          <p className="text-small text-body">
            {account.member.generation} {account.member.name} 학회원으로 등록되어 있습니다.
          </p>
          {next && isAdminPath(next) && !account.admin ? (
            <p className="text-small text-muted">
              이동하려던 페이지는 운영자만 이용할 수 있습니다.
            </p>
          ) : next ? (
            <ButtonLink href={next} variant="dark">
              이전 작업으로 돌아가기
            </ButtonLink>
          ) : null}
        </>
      ) : (
        <div className="grid gap-3">
          <p className="text-small text-body">{registerStanding(account.pending)}</p>
          <div>
            <RegisterButton pending={account.pending} />
          </div>
        </div>
      )}
      <StatusMessage status={status} />
      <Button variant="secondary" disabled={busy !== null} onClick={signOut}>
        {busy === "signout" ? "로그아웃 중…" : "로그아웃"}
      </Button>
    </>
  );
}
