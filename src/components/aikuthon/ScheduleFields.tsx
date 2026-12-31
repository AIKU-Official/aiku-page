import type { ComponentProps, ReactNode } from "react";

import { FieldPair } from "@/components/edit/EditFields";
import type { AikuthonForm } from "@/lib/aikuthons/aikuthon-edits";
import { ANNOUNCED_DAYS } from "@/lib/aikuthons/schedule";

type ScheduleKey =
  "applyOpens" | "applyCloses" | "applyUrl" | "results" | "announcedFrom" | "announcedUntil";

/**
 * An AIKUTHON's schedule in its editor (AikuthonEditor): applications, the results day and
 * how long the contest is announced, by which the home page, the Dashboard and AIKUTHON
 * announce it. Each day may only be chosen in its place in that order.
 */
export function ScheduleFields({
  now,
  text,
}: {
  now: AikuthonForm;
  /** The editor's own text field (textFields). */
  text: (
    key: ScheduleKey,
    label: string,
    more?: Omit<ComponentProps<"input">, "value" | "onChange">,
  ) => ReactNode;
}) {
  const last = now.ends || now.starts;
  return (
    <div className="grid gap-4 border-t border-soft-line pt-5">
      <p className="text-small text-muted">
        일정을 입력하면 홈페이지, Dashboard, AIKUTHON에 대회 안내 카드가 표시됩니다. 안내 기간을
        비워 두면 참가 신청(신청이 없으면 대회) {ANNOUNCED_DAYS}일 전부터 결과 발표(발표일이 없으면
        대회) {ANNOUNCED_DAYS}일 뒤까지 안내합니다.
      </p>
      <FieldPair>
        {text("applyOpens", "참가 신청 시작일 (선택)", { type: "date", max: now.starts })}
        {text("applyCloses", "참가 신청 마감일 (선택)", {
          type: "date",
          min: now.applyOpens,
          max: now.starts,
        })}
      </FieldPair>
      {text("applyUrl", "참가 신청 링크 (선택)", { placeholder: "https://…" })}
      {text("results", "결과 발표일 (선택)", { type: "date", min: last })}
      <FieldPair>
        {text("announcedFrom", "안내 시작일 (선택)", {
          type: "date",
          max: now.applyOpens || now.starts,
        })}
        {text("announcedUntil", "안내 종료일 (선택)", { type: "date", min: now.results || last })}
      </FieldPair>
    </div>
  );
}
