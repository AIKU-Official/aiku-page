"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ErrorNotice } from "@/components/ui/ErrorNotice";
import { runOp } from "@/lib/ops/client";

/** Forgetting the whole change history, for roots: history.clear, beside the list's name. */
export function ClearHistory({ total }: { total: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [plan, setPlan] = useState<{ count: number; from: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (dry: boolean) => {
    setError(null);
    setPlan(null);
    setBusy(true);
    const result = await runOp<{ count: number; from: string }>(
      "history.clear",
      dry ? { dry_run: true } : {},
    );
    setBusy(false);
    if (!result.ok) setError(result.message);
    else if (dry) setPlan(result.data);
    else router.refresh();
  };

  return (
    <>
      {total > 0 ? (
        <Button
          variant="secondary"
          size="sm"
          fullWidthOnMobile={false}
          className="ml-auto"
          disabled={busy}
          onClick={() => void run(true)}
        >
          {busy ? "확인 중…" : "전체 삭제"}
        </Button>
      ) : null}
      {error ? <ErrorNotice className="w-full">{error}</ErrorNotice> : null}
      {plan ? (
        <ConfirmDialog
          title="변경 기록을 모두 삭제하시겠습니까?"
          confirmLabel="전체 삭제"
          tone="danger"
          onConfirm={() => void run(false)}
          onCancel={() => setPlan(null)}
        >
          {`${plan.from}부터의 기록 ${plan.count}건이 영구히 삭제됩니다. 현재까지 변경된 내용은 유지되며, 삭제 후에는 되돌릴 수 없습니다.`}
        </ConfirmDialog>
      ) : null}
    </>
  );
}
