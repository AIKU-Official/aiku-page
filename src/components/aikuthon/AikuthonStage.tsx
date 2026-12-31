"use client";

import { useMemo } from "react";

import { ButtonLink } from "@/components/ui/Button";
import { ArrowUpRightIcon } from "@/components/ui/icons";
import { NoticeBadge } from "@/components/ui/NoticeCard";
import { STAGE_LABELS, stageCountdown } from "@/lib/aikuthons/schedule";
import type { Aikuthon } from "@/lib/aikuthons/types";
import { useAnnounced } from "@/lib/aikuthons/use-announced";

import { JuniorthonApply } from "./JuniorthonApply";

/**
 * Where a coming contest stands, in its own card on AIKUTHON, as its announcement says it
 * on the home page (AikuthonNoticeCard): the badge beside its days, and while applications
 * are open the button to the form, or for a JUNIORTHON without one, to apply here. Nothing for a contest that is not announced (every
 * contest of the past). It follows the browser's clock.
 */
export function AikuthonStage({
  event,
  checkedAt,
  part,
}: {
  event: Aikuthon;
  /** When the page looked the contest up (ms); the page as built shows that moment. */
  checkedAt: number;
  /** The badge, or the application button. */
  part: "badge" | "apply";
}) {
  const notice = useMemo(() => ({ events: [event], checkedAt }), [event, checkedAt]);
  const announced = useAnnounced(notice);
  if (!announced) return null;
  const { phase, count } = announced;
  if (part === "badge") {
    return (
      <NoticeBadge countdown={stageCountdown(event, phase, count)}>
        {STAGE_LABELS[phase]}
      </NoticeBadge>
    );
  }
  if (phase !== "applying") return null;
  // A JUNIORTHON without a form of its own takes applications here.
  if (!event.schedule.applyUrl) {
    return event.kind === "juniorthon" ? <JuniorthonApply event={event} /> : null;
  }
  return (
    <ButtonLink
      href={event.schedule.applyUrl}
      variant="dark"
      fullWidthOnMobile={false}
      className="shrink-0"
    >
      참가 신청
      <ArrowUpRightIcon className="size-4" />
    </ButtonLink>
  );
}
