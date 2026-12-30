"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import type { Status } from "@/components/ui/StatusMessage";
import { loginIdToEmail } from "@/lib/auth/login-id";
import { loadMembership } from "@/lib/auth/member";
import { rememberReturnPath, returnTo } from "@/lib/auth/return-to";
import { getAuthClient, type MemberAuthProvider } from "@/lib/supabase/auth-client";

/**
 * Signing in, by any of the three methods, and out again. `next` is where a member goes
 * once signed in; `failed` that an attempt with Google or GitHub came back without success.
 */
export function useSignIn({ next, failed }: { next?: string; failed: boolean }) {
  const router = useRouter();
  const [status, setStatus] = useState<Status>(
    failed ? { tone: "error", message: "로그인하지 못했습니다. 다시 시도해 주세요." } : null,
  );
  // Which action is running; its button shows the progress and all are disabled meanwhile.
  const [busy, setBusy] = useState<MemberAuthProvider | "password" | "signout" | null>(null);

  const signInWith = async (provider: MemberAuthProvider) => {
    setBusy(provider);
    setStatus(null);
    // The callback page reads it once Google or GitHub sends the visitor back.
    rememberReturnPath(next ?? null);
    const { error } = await getAuthClient().auth.signInWithOAuth({
      provider,
      options: { redirectTo: `${window.location.origin}/login/callback` },
    });
    if (error) {
      setBusy(null);
      setStatus({
        tone: "error",
        message: "로그인을 시작하지 못했습니다. 잠시 후 다시 시도해 주세요.",
      });
    }
  };

  const signInWithPassword = async (loginId: string, password: string) => {
    setBusy("password");
    setStatus(null);
    const { error } = await getAuthClient().auth.signInWithPassword({
      email: loginIdToEmail(loginId),
      password,
    });
    if (error) {
      setBusy(null);
      setStatus({ tone: "error", message: "아이디 또는 비밀번호가 올바르지 않습니다." });
      return;
    }
    // Accounts not yet linked to a roster member go through sign-up first.
    const { member } = await loadMembership();
    returnTo(router, member ? (next ?? "/") : "/login/register");
  };

  const signOut = async () => {
    setBusy("signout");
    await getAuthClient().auth.signOut();
    setBusy(null);
    setStatus({ tone: "success", message: "로그아웃했습니다." });
  };

  return { status, busy, signInWith, signInWithPassword, signOut };
}

export type SignIn = ReturnType<typeof useSignIn>;
