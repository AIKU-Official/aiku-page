"use client";

import { useEffect, useState } from "react";

import { getLinkedLogins } from "@/actions/membership";
import { Button, ButtonLink } from "@/components/ui/Button";
import { ErrorNotice } from "@/components/ui/ErrorNotice";
import { Pill } from "@/components/ui/Pill";
import { StatusMessage } from "@/components/ui/StatusMessage";
import { currentAccessToken } from "@/lib/auth/signed-in-data";
import { type ActionResult, answerOf } from "@/lib/result";
import { type MemberAuthProvider, startLinking } from "@/lib/supabase/auth-client";

import { EditPanel } from "./EditPanel";

const LOGIN_METHODS: { id: "email" | MemberAuthProvider; label: string }[] = [
  { id: "email", label: "AIKU 아이디" },
  { id: "google", label: "Google" },
  { id: "github", label: "GitHub" },
];

/** Which sign-in methods lead to this member, and a way to add Google or GitHub. */
export function LoginMethods() {
  const [linked, setLinked] = useState<ActionResult<string[]> | null>(null);
  const [linking, setLinking] = useState<MemberAuthProvider | null>(null);
  const [refused, setRefused] = useState(false);
  // Set by the callback page after an attempt to add a method.
  const [result] = useState(() =>
    typeof window === "undefined"
      ? null
      : new URLSearchParams(window.location.search).get("linked"),
  );

  useEffect(() => {
    let cancelled = false;
    void answerOf(currentAccessToken().then(getLinkedLogins)).then((answer) => {
      if (!cancelled) setLinked(answer);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const link = async (provider: MemberAuthProvider) => {
    setRefused(false);
    setLinking(provider);
    const { error } = await startLinking(provider);
    if (!error) return;
    setLinking(null);
    setRefused(true);
  };

  return (
    <EditPanel
      id="logins"
      title="로그인 방법"
      hint="연결한 방법 중 어느 것으로 로그인해도 같은 계정과 프로필로 연결됩니다."
    >
      {linked && !linked.ok ? (
        <ErrorNotice>{linked.message}</ErrorNotice>
      ) : (
        <ul className="divide-y divide-soft-line border-y border-soft-line">
          {LOGIN_METHODS.map((method) => {
            const isLinked = linked?.data.includes(method.id);
            return (
              <li key={method.id} className="flex min-h-14 items-center justify-between gap-4 py-2">
                <span className="font-medium text-ink">{method.label}</span>
                {linked === null ? (
                  <span className="text-small text-muted">확인 중…</span>
                ) : isLinked ? (
                  <Pill tone="bg-green-100 text-green-800">연결됨</Pill>
                ) : method.id === "email" ? (
                  <ButtonLink
                    href="/login/signup"
                    variant="secondary"
                    size="sm"
                    fullWidthOnMobile={false}
                  >
                    아이디 만들기
                  </ButtonLink>
                ) : (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    fullWidthOnMobile={false}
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
      )}
      <StatusMessage
        status={
          refused
            ? { tone: "error", message: "연결하지 못했습니다. 잠시 후 다시 시도해 주세요." }
            : result === "1"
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
