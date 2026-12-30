"use client";

import { useEffect, useState } from "react";

import { getLinkedLogins } from "@/actions/membership";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Pill } from "@/components/ui/Pill";
import { StatusMessage } from "@/components/ui/StatusMessage";
import { currentAccessToken } from "@/lib/auth/signed-in-data";
import { type MemberAuthProvider, startLinking } from "@/lib/supabase/auth-client";

import { EditPanel } from "./EditPanel";

const LOGIN_METHODS: { id: "email" | MemberAuthProvider; label: string }[] = [
  { id: "email", label: "AIKU 아이디" },
  { id: "google", label: "Google" },
  { id: "github", label: "GitHub" },
];

/** Which sign-in methods lead to this member, and a way to add Google or GitHub. */
export function LoginMethods() {
  const [linked, setLinked] = useState<string[] | null>(null);
  const [linking, setLinking] = useState<MemberAuthProvider | null>(null);
  // Set by the callback page after an attempt to add a method.
  const [result] = useState(() =>
    typeof window === "undefined"
      ? null
      : new URLSearchParams(window.location.search).get("linked"),
  );

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const response = await getLinkedLogins(await currentAccessToken());
      if (!cancelled) setLinked(response.ok ? response.data : []);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const link = async (provider: MemberAuthProvider) => {
    setLinking(provider);
    const { error } = await startLinking(provider);
    if (error) setLinking(null);
  };

  return (
    <EditPanel
      id="logins"
      title="로그인 방법"
      hint="연결한 방법 중 어느 것으로 로그인해도 같은 계정과 프로필로 연결됩니다."
    >
      <ul className="divide-y divide-soft-line border-y border-soft-line">
        {LOGIN_METHODS.map((method) => {
          const isLinked = linked?.includes(method.id);
          return (
            <li key={method.id} className="flex min-h-14 items-center justify-between gap-4 py-2">
              <span className="font-medium text-ink">{method.label}</span>
              {linked === null ? (
                <span className="text-small text-muted">확인 중…</span>
              ) : isLinked ? (
                <Pill tone="bg-green-100 text-green-800">연결됨</Pill>
              ) : method.id === "email" ? (
                <ButtonLink href="/login/signup" variant="secondary" size="sm">
                  아이디 만들기
                </ButtonLink>
              ) : (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={linking !== null}
                  onClick={() => link(method.id as MemberAuthProvider)}
                >
                  {linking === method.id ? "이동 중…" : "연결"}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      <StatusMessage
        status={
          result === "1"
            ? { tone: "success", message: "로그인 방법을 연결했습니다." }
            : result === "0"
              ? {
                  tone: "error",
                  message:
                    "연결하지 못했습니다. 그 계정이 이미 다른 학회원에게 연결되어 있을 수 있습니다.",
                }
              : null
        }
      />
    </EditPanel>
  );
}
