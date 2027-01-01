import { AIKUTHON_FORMATS } from "./kinds";
import type { Aikuthon } from "./types";

// An AIKUTHON's facts in a few words, for its card and its announcement. Pure.

/** "데이터톤 · 무박 2일 · Kaggle". */
export function formatRun(event: Aikuthon): string {
  return [
    AIKUTHON_FORMATS[event.format],
    event.mode === "online" ? "온라인" : null,
    event.overnight ? "무박 2일" : null,
    event.platform || null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** "2인 1팀", "2~4인 1팀", "개인전", or null when not known. */
export function teamSizeText(teamSize: Aikuthon["teamSize"]): string | null {
  if (!teamSize) return null;
  if (teamSize.max === 1) return "개인전";
  return teamSize.min === teamSize.max
    ? `${teamSize.min}인 1팀`
    : `${teamSize.min}~${teamSize.max}인 1팀`;
}

/** What a coming contest's announcement says of it: "데이터톤 · 무박 2일 · 고려대 하나스퀘어 · 2인 1팀". */
export function announcedFacts(event: Aikuthon): string {
  return [
    AIKUTHON_FORMATS[event.format],
    event.overnight ? "무박 2일" : null,
    event.mode === "online" ? "온라인" : event.venue || null,
    teamSizeText(event.teamSize),
  ]
    .filter(Boolean)
    .join(" · ");
}
