"use client";

import { type FormEvent, useEffect, useRef, useState } from "react";

import { decideDeviceCode, showDeviceCode } from "@/actions/oauth";
import { ApprovalCard, ApproverGate } from "@/components/auth/ApprovalCard";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/fields";
import { currentAccessToken } from "@/lib/auth/signed-in-data";
import type { DeviceRequest } from "@/lib/oauth/approvals";
import { answerOf } from "@/lib/result";

type Step =
  | { kind: "enter" }
  | { kind: "confirm"; request: DeviceRequest }
  | { kind: "done"; approved: boolean };

/**
 * /cli: connecting the aiku command to the signed-in member. The terminal shows
 * a code and opens this page with it; the member checks the code and the
 * device and presses 연결 or 거절. Without a code in the address, they type it.
 */
export function DeviceApproval({ initialCode }: { initialCode: string | null }) {
  const returnPath = initialCode ? `/cli?code=${initialCode}` : "/cli";
  return (
    <ApproverGate returnPath={returnPath} what="터미널을 연결하려면">
      {(member) => (
        <DeviceSteps
          initialCode={initialCode}
          memberLabel={`${member.generation} ${member.name}`}
        />
      )}
    </ApproverGate>
  );
}

function DeviceSteps({
  initialCode,
  memberLabel,
}: {
  initialCode: string | null;
  memberLabel: string;
}) {
  const [step, setStep] = useState<Step>({ kind: "enter" });
  const [code, setCode] = useState(initialCode ?? "");
  const [error, setError] = useState<string | null>(null);
  // Which button is working; its label shows it and every button waits.
  const [busy, setBusy] = useState<"show" | "approve" | "deny" | null>(null);

  const show = async (typed: string) => {
    setBusy("show");
    setError(null);
    const result = await answerOf(
      currentAccessToken().then((token) => showDeviceCode(token, typed)),
    );
    setBusy(null);
    if (result.ok) setStep({ kind: "confirm", request: result.data });
    else setError(result.message);
  };

  // Opened from the terminal with ?code=: look it up at once, as if 확인 were pressed.
  const started = useRef(false);
  useEffect(() => {
    if (!initialCode || started.current) return;
    started.current = true;
    void show(initialCode);
  }, [initialCode]);

  const decide = async (request: DeviceRequest, approve: boolean) => {
    setBusy(approve ? "approve" : "deny");
    setError(null);
    const result = await answerOf(
      currentAccessToken().then((token) => decideDeviceCode(token, request.userCode, approve)),
    );
    setBusy(null);
    if (result.ok) setStep({ kind: "done", approved: approve });
    else setError(result.message);
  };

  if (step.kind === "done") {
    return step.approved ? (
      <ApprovalCard
        title="연결했습니다"
        lead="터미널로 돌아가세요. 곧 로그인이 끝납니다. 이 창은 닫아도 됩니다."
      />
    ) : (
      <ApprovalCard
        title="거절했습니다"
        lead="이 기기는 내 계정에 연결되지 않았습니다. 이 창은 닫아도 됩니다."
      />
    );
  }

  if (step.kind === "confirm") {
    const { request } = step;
    return (
      <ApprovalCard
        title="이 기기를 내 AIKU 계정에 연결하시겠습니까?"
        lead={`연결하면 이 기기의 AIKU CLI가 ${memberLabel} 학회원의 권한으로 작업합니다.`}
        rows={[
          [
            "코드",
            <span key="code" className="font-mono tracking-[0.12em]">
              {request.userCode}
            </span>,
          ],
          ["앱", request.clientName],
          ...(request.deviceName ? [["기기", request.deviceName] as [string, string]] : []),
          ["계정", memberLabel],
        ]}
        note="터미널에 표시된 코드와 같은지 확인하세요. 본인이 시작하지 않은 연결이라면 거절하세요."
        error={error}
        actions={
          <>
            <Button variant="dark" disabled={busy !== null} onClick={() => decide(request, true)}>
              {busy === "approve" ? "연결 중…" : "연결"}
            </Button>
            <Button
              variant="secondary"
              disabled={busy !== null}
              onClick={() => decide(request, false)}
            >
              {busy === "deny" ? "거절 중…" : "거절"}
            </Button>
          </>
        }
      />
    );
  }

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void show(code);
  };
  return (
    <form onSubmit={submit} className="contents">
      <ApprovalCard
        title="터미널에 표시된 코드를 입력해 주세요"
        lead="터미널에서 AIKU CLI로 로그인하면 8자리 코드가 표시됩니다."
        error={error}
        actions={
          <div className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-end gap-2 max-sm:grid-cols-1">
            <TextField
              label="코드"
              name="code"
              value={code}
              onChange={(event) => setCode(event.target.value)}
              placeholder="ABCD-EFGH"
              autoComplete="one-time-code"
              autoCapitalize="characters"
              spellCheck={false}
              required
              maxLength={12}
              className="min-h-12 font-mono tracking-[0.12em] uppercase max-sm:min-h-11"
            />
            <Button type="submit" variant="dark" disabled={busy !== null}>
              {busy === "show" ? "확인 중…" : "확인"}
            </Button>
          </div>
        }
      />
    </form>
  );
}
