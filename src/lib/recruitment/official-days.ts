/**
 * What the official days of a recruiting round are called, by the one name each has
 * everywhere (`official_days` in the database, where the rules that follow them are kept:
 * shared_rights_day and handover_day are worked out of these and entered nowhere).
 */
export const RECRUITING_DAYS = {
  recruiting_start_day: "리크루팅 시작일",
  recruiting_close_day: "리크루팅 마감일",
  recruiting_final_day: "최종합격자 발표일",
} as const;

/** The days the change of generations goes by, all worked out: of a round's days, and the last of the OT. */
export const HANDOVER_DAYS = {
  shared_rights_day: "공동 권한 시작일",
  handover_day: "권한 전환일",
  season_start_day: "시즌 시작일",
} as const;
