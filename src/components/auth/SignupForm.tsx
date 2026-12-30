"use client";

import clsx from "clsx";
import Link from "next/link";
import { type FormEvent, useState } from "react";

import { signUpWithPassword } from "@/actions/membership";
import { IdentityFields } from "@/components/auth/IdentityFields";
import { MemberConfirmed } from "@/components/auth/MemberConfirmed";
import { RegisterButton, registerStanding } from "@/components/auth/RegisterNotice";
import { Button, ButtonLink } from "@/components/ui/Button";
import { adminFormClassName, TextField } from "@/components/ui/fields";
import { Notice } from "@/components/ui/Notice";
import { type Status, StatusMessage } from "@/components/ui/StatusMessage";
import { loginIdToEmail, MIN_PASSWORD_LENGTH } from "@/lib/auth/login-id";
import { useMemberAccount, watchMemberAccount } from "@/lib/auth/member";
import { answerOf } from "@/lib/result";
import { getAuthClient } from "@/lib/supabase/auth-client";

/** Sign-up with an AIKU ID and password; identity is checked against the roster in the same step. */
export function SignupForm({ generations }: { generations: string[] }) {
  const [status, setStatus] = useState<Status>(null);
  const [pending, setPending] = useState(false);
  const [confirmed, setConfirmed] = useState<{ message: string; signedIn: boolean } | null>(null);
  const account = useMemberAccount({ eager: true });

  if (confirmed?.signedIn) {
    return <MemberConfirmed message={confirmed.message} />;
  }
  if (confirmed) {
    return (
      <Notice title={confirmed.message} status action={{ href: "/login", label: "로그인" }}>
        계정을 만들었습니다. 로그인해 주세요.
      </Notice>
    );
  }

  // Someone already signed in has no use for a second sign-up form.
  if (account) {
    return (
      <Notice
        title="이미 로그인되어 있습니다."
        actions={
          account.member ? (
            <ButtonLink href="/profile" variant="dark" size="sm">
              내 프로필 보기
            </ButtonLink>
          ) : (
            <RegisterButton pending={account.pending} />
          )
        }
      >
        {account.member
          ? `${account.member.generation} ${account.member.name} 학회원 계정입니다.`
          : registerStanding(account.pending)}
      </Notice>
    );
  }

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const loginId = String(form.get("loginId") ?? "");
    const password = String(form.get("password") ?? "");
    if (password !== form.get("passwordConfirm")) {
      setStatus({ tone: "error", message: "비밀번호가 서로 다릅니다." });
      return;
    }

    setPending(true);
    setStatus(null);
    const result = await answerOf(
      signUpWithPassword({
        loginId,
        password,
        name: form.get("name"),
        generation: form.get("generation"),
        studentId: form.get("studentId"),
      }),
    );
    if (!result.ok) {
      setPending(false);
      setStatus({ tone: "error", message: result.message });
      return;
    }

    // Verified, so sign in. The header starts following the session here; it
    // had none to follow when it loaded.
    watchMemberAccount();
    const { error } = await getAuthClient().auth.signInWithPassword({
      email: loginIdToEmail(loginId),
      password,
    });
    setPending(false);
    setStatus(null);
    setConfirmed({ message: result.message, signedIn: !error });
  };

  return (
    <form onSubmit={onSubmit} className={clsx(adminFormClassName, "w-full max-w-[520px]")}>
      <div>
        <h2 className="text-subheading">회원가입</h2>
        <p className="mt-1 text-small text-muted">
          AIKU 학회원 명단과 대조해 본인임을 확인합니다. 학번은 본인 확인에만 쓰이고 공개되지
          않습니다.
        </p>
      </div>
      <TextField
        label="아이디"
        name="loginId"
        autoComplete="username"
        autoCapitalize="none"
        spellCheck={false}
        placeholder="영문 소문자, 숫자 4~20자"
        pattern="[A-Za-z0-9][A-Za-z0-9._\-]{3,19}"
        required
        maxLength={20}
      />
      <TextField
        label="비밀번호"
        name="password"
        type="password"
        autoComplete="new-password"
        placeholder={`${MIN_PASSWORD_LENGTH}자 이상`}
        required
        minLength={MIN_PASSWORD_LENGTH}
        maxLength={72}
      />
      <TextField
        label="비밀번호 확인"
        name="passwordConfirm"
        type="password"
        autoComplete="new-password"
        required
        maxLength={72}
      />
      <IdentityFields generations={generations} />
      <StatusMessage status={status} />
      <Button type="submit" variant="dark" disabled={pending}>
        {pending ? "확인 중…" : "회원가입"}
      </Button>
      <p className="text-center text-small text-muted">
        이미 계정이 있으신가요?{" "}
        <Link
          href="/login"
          className="font-semibold text-green-800 underline-offset-4 hover:underline"
        >
          로그인
        </Link>
      </p>
    </form>
  );
}
