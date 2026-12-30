import type { RecruitmentPhase } from "@/lib/recruitment/phase";

/** Where a round stands, in the officers' words. */
export const PHASE_LABELS: Record<RecruitmentPhase, string> = {
  none: "안내 기간 아님",
  upcoming: "리크루팅 예정",
  open: "지원 중",
  closed: "지원 마감",
};
