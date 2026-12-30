"use client";

import { useState } from "react";

import { approveAuthorization } from "@/actions/oauth";
import { ApprovalCard, ApproverGate } from "@/components/auth/ApprovalCard";
import { Button } from "@/components/ui/Button";
import { currentAccessToken } from "@/lib/auth/signed-in-data";
import { answerOf } from "@/lib/result";
import { subjectParticle } from "@/lib/ui/korean";

/**
 * /oauth/authorize: an app (an MCP client such as Claude) asks to act with the
 * signed-in member's AIKU account. 허용 sends the browser back to the app with
 * a code; 거절 sends it back with access_denied.
 */
export function ClientConsent({
  clientName,
  redirectHost,
  params,
  denyUrl,
  returnPath,
}: {
  clientName: string;
  /** Where the browser goes afterwards, shown so the member can tell the app apart. */
  redirectHost: string;
  /** The request as it reached the page, judged again by the action. */
  params: Record<string, string>;
  denyUrl: string;
  returnPath: string;
}) {
  const [busy, setBusy] = useState<"allow" | "deny" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const allow = async () => {
    setBusy("allow");
    setError(null);
    const result = await answerOf(
      currentAccessToken().then((token) => approveAuthorization(token, params)),
    );
    if (!result.ok) {
      setBusy(null);
      setError(result.message);
      return;
    }
    // The button keeps saying so while the browser leaves for the app.
    window.location.assign(result.data.redirectTo);
  };

  const deny = () => {
    setBusy("deny");
    window.location.assign(denyUrl);
  };

  return (
    <ApproverGate returnPath={returnPath} what="앱을 연결하려면">
      {(member) => {
        const memberLabel = `${member.generation} ${member.name}`;
        return (
          <ApprovalCard
            title={`${clientName}${subjectParticle(clientName)} 내 AIKU 계정으로 작업하도록 허용하시겠습니까?`}
            lead={`허용하면 이 앱이 ${memberLabel} 학회원의 권한으로 AIKU에서 작업할 수 있습니다.`}
            rows={[
              ["앱", clientName],
              ["이동할 주소", redirectHost],
              ["계정", memberLabel],
            ]}
            note="본인이 시작하지 않은 연결이라면 거절하세요. 연결은 앱에서 로그아웃하면 끝납니다."
            error={error}
            actions={
              <>
                <Button variant="dark" disabled={busy !== null} onClick={allow}>
                  {busy === "allow" ? "허용 중…" : "허용"}
                </Button>
                <Button variant="secondary" disabled={busy !== null} onClick={deny}>
                  {busy === "deny" ? "거절 중…" : "거절"}
                </Button>
              </>
            }
          />
        );
      }}
    </ApproverGate>
  );
}
