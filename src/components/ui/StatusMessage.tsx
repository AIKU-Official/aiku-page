import clsx from "clsx";

import { ErrorNotice } from "@/components/ui/ErrorNotice";

export type StatusTone = "info" | "success" | "error";
export type Status = { tone: StatusTone; message: string } | null;

const toneClassName: Record<Exclude<StatusTone, "error">, string> = {
  info: "border-line bg-surface-soft text-muted",
  success: "border-green-500/30 bg-green-50 text-green-800",
};

/** How a form's action went; an error is said as everywhere else (ErrorNotice). */
export function StatusMessage({ status, className }: { status: Status; className?: string }) {
  if (!status?.message) {
    return null;
  }
  if (status.tone === "error") {
    return <ErrorNotice className={className}>{status.message}</ErrorNotice>;
  }
  return (
    <p
      role="status"
      className={clsx(
        "rounded-control border px-4 py-3 text-small",
        toneClassName[status.tone],
        className,
      )}
    >
      {status.message}
    </p>
  );
}
