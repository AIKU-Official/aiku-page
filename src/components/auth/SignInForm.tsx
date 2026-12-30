"use client";

import Link from "next/link";
import { type FormEvent, type ReactNode, useSyncExternalStore } from "react";

import { Button } from "@/components/ui/Button";
import { CheckboxField, TextField } from "@/components/ui/fields";
import { GitHubIcon, GoogleIcon } from "@/components/ui/icons";
import { StatusMessage } from "@/components/ui/StatusMessage";
import {
  getRememberMember,
  type MemberAuthProvider,
  setRememberMember,
  subscribeRememberMember,
} from "@/lib/supabase/auth-client";

import type { SignIn } from "./use-sign-in";

const providers: { id: MemberAuthProvider; label: string; icon: ReactNode }[] = [
  { id: "google", label: "Google로 계속하기", icon: <GoogleIcon className="size-[18px]" /> },
  { id: "github", label: "GitHub로 계속하기", icon: <GitHubIcon className="size-[18px]" /> },
];

/** The three ways of signing in: an AIKU ID with its password, Google and GitHub. */
export function SignInForm({
  ready,
  signIn: { status, busy, signInWith, signInWithPassword },
}: {
  /** It is known that nobody is signed in. */
  ready: boolean;
  signIn: SignIn;
}) {
  const disabled = busy !== null || !ready;
  // "자동 로그인": on keeps the session after the browser closes. It applies to
  // all three sign-in methods.
  const remember = useSyncExternalStore(subscribeRememberMember, getRememberMember, () => true);

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void signInWithPassword(String(form.get("loginId") ?? ""), String(form.get("password") ?? ""));
  };

  return (
    <>
      <div>
        <h2 className="text-subheading">회원 로그인</h2>
        <p className="mt-1 text-small text-muted">
          Google, GitHub 또는 AIKU 아이디로 로그인합니다. 어느 것으로 로그인해도 같은 학회원으로
          연결됩니다.
        </p>
      </div>
      <form onSubmit={onSubmit} className="grid gap-4">
        <TextField
          label="아이디"
          name="loginId"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          required
          maxLength={20}
        />
        <TextField
          label="비밀번호"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          maxLength={72}
        />
        <CheckboxField
          label="자동 로그인"
          checked={remember}
          onChange={(event) => setRememberMember(event.target.checked)}
        />
        <StatusMessage status={status} />
        <Button type="submit" variant="dark" disabled={disabled}>
          {busy === "password" ? "로그인 중…" : "로그인"}
        </Button>
      </form>
      <p className="text-center text-small text-muted">
        아직 계정이 없으신가요?{" "}
        <Link
          href="/login/signup"
          className="font-semibold text-green-800 underline-offset-4 hover:underline"
        >
          회원가입
        </Link>
      </p>
      <div className="flex items-center gap-3 text-small text-muted" aria-hidden="true">
        <span className="h-px flex-1 bg-line" />
        또는
        <span className="h-px flex-1 bg-line" />
      </div>
      <div className="grid gap-2.5">
        {providers.map((provider) => (
          <Button
            key={provider.id}
            variant="secondary"
            disabled={disabled}
            onClick={() => signInWith(provider.id)}
          >
            {provider.icon}
            {busy === provider.id ? "이동 중…" : provider.label}
          </Button>
        ))}
      </div>
    </>
  );
}
