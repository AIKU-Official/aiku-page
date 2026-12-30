"use client";

import clsx from "clsx";
import { type FormEvent, useState } from "react";

import { registerMember } from "@/actions/membership";
import { IdentityFields } from "@/components/auth/IdentityFields";
import { MemberConfirmed } from "@/components/auth/MemberConfirmed";
import { Button } from "@/components/ui/Button";
import { adminFormClassName } from "@/components/ui/fields";
import { Loading } from "@/components/ui/Loading";
import { Notice } from "@/components/ui/Notice";
import { type Status, StatusMessage } from "@/components/ui/StatusMessage";
import { refreshMemberAccount, useMemberAccount } from "@/lib/auth/member";
import { currentAccessToken } from "@/lib/auth/signed-in-data";
import { answerOf } from "@/lib/result";

/** First sign-in: the visitor proves which roster member they are. */
export function RegisterForm({ generations }: { generations: string[] }) {
  const account = useMemberAccount({ eager: true });
  const [status, setStatus] = useState<Status>(null);
  const [pending, setPending] = useState(false);
  // Set to the confirmation text once this visit links the account.
  const [linkedMessage, setLinkedMessage] = useState<string | null>(null);

  if (account === undefined) {
    return <Loading>계정을 확인 중입니다…</Loading>;
  }

  if (account === null) {
    return (
      <Notice action={{ href: "/login", label: "로그인" }}>
        회원 등록은 로그인한 뒤에 할 수 있습니다.
      </Notice>
    );
  }

  if (account.member || linkedMessage) {
    return (
      <MemberConfirmed
        message={
          account.member
            ? `${account.member.generation} ${account.member.name} 학회원으로 확인되었습니다.`
            : (linkedMessage ?? "")
        }
      />
    );
  }

  const providerName =
    account.provider === "google" ? "Google" : account.provider === "github" ? "GitHub" : null;

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setStatus(null);

    const identity = {
      name: form.get("name"),
      generation: form.get("generation"),
      studentId: form.get("studentId"),
    };
    const result = await answerOf(
      currentAccessToken().then((accessToken) => registerMember({ accessToken, ...identity })),
    );
    setPending(false);

    if (!result.ok) {
      setStatus({ tone: "error", message: result.message });
    } else if (result.data === "linked") {
      setStatus(null);
      setLinkedMessage(result.message);
      void refreshMemberAccount();
    } else {
      setStatus({ tone: "error", message: result.message });
    }
  };

  return (
    <form onSubmit={onSubmit} className={clsx(adminFormClassName, "w-full max-w-[520px]")}>
      <div>
        <h2 className="text-subheading">회원 등록</h2>
        <p className="mt-1 text-small text-muted">
          {providerName ? `${providerName} 계정으로는` : "이 계정으로는"} 처음 로그인하셨습니다.
          아래 정보로 한 번 확인하면 기존 계정과 같은 학회원으로 연결됩니다. 학번은 본인 확인에만
          쓰이고 공개되지 않습니다. 이미 가입한 계정으로 로그인해 프로필 수정의 로그인 방법 항목에서
          바로 연결할 수도 있습니다.
        </p>
      </div>
      <IdentityFields generations={generations} />
      <StatusMessage
        status={
          status ??
          (account.pending
            ? {
                tone: "info",
                message:
                  "이전에 제출한 정보는 운영자가 확인하고 있습니다. 정보를 수정하여 다시 제출할 수도 있습니다.",
              }
            : null)
        }
      />
      <Button type="submit" variant="dark" disabled={pending}>
        {pending ? "확인 중…" : "학회원 확인"}
      </Button>
    </form>
  );
}
