import type { AikuthonFormat, AikuthonKind } from "@/lib/aikuthons/kinds";
import { type NamedPerson } from "@/lib/members/types";
import type { Rank } from "@/lib/ranks";

import type { Reveal } from "./reveal";

/** One AIKUTHON, or a joint datathon held with another society. */
export type Aikuthon = {
  id: string;
  /** Edition number; null for a joint datathon without one. */
  edition: number | null;
  /** A regular edition, one for 주니어 (JUNIORTHON), or one held with other societies. */
  kind: AikuthonKind;
  format: AikuthonFormat;
  name: string;
  /** ISO dates. */
  startsOn: string;
  /** "month" when only the month is known. */
  datePrecision: "day" | "month";
  endsOn: string | null;
  venue: string;
  mode: "offline" | "online";
  /** Run through the night; null when not known. */
  overnight: boolean | null;
  /** People per team; both 1 for an individual contest; null when not known. */
  teamSize: { min: number; max: number } | null;
  /** Where submissions were scored, e.g. "Kaggle"; "" when not known. */
  platform: string;
  partners: AikuthonPartner[];
  tracks: string[];
  taskTitle: string;
  taskDescription: string;
  metric: string;
  /** Fields of the task, in the project tag vocabulary. */
  tags: string[];
  competitionUrl: string | null;
  /**
   * Whether its task (title, description, metric, competition page, tags) is revealed; until
   * then those are empty for everyone, and only those who keep the page see them, in its editor.
   */
  taskRevealed: boolean;
  /** When it becomes public: by itself on the day, or as it was set by hand. */
  taskReveal: Reveal;
  awards: AikuthonAward[];
  /** The people who ran it, in their stored order; empty when not recorded. */
  organizers: NamedPerson[];
  /** A JUNIORTHON's teams by number, once revealed; empty until then and for any other. */
  teams: AikuthonTeam[];
  /** Its schedule around the day, for announcing it; all empty for the contests of the past. */
  schedule: AikuthonSchedule;
};

/**
 * ISO Korean dates (and the link) around a contest, each null when not set:
 * see schedule.ts for what an empty one reads as.
 */
export type AikuthonSchedule = {
  announcedFrom: string | null;
  applyStartDay: string | null;
  applyCloseDay: string | null;
  applyUrl: string | null;
  announcedUntil: string | null;
};

export type AikuthonTeam = { number: number; people: NamedPerson[] };

export type AikuthonPartner = {
  name: string;
  /** 주최 with AIKU, 주관 (an institution that oversaw it), or 후원. */
  role: AikuthonPartnerRole;
};

export type AikuthonPartnerRole = "co_host" | "supervisor" | "sponsor";

/** One winning team; a rank may have several (HAIKUTHON's three 최우수상). */
export type AikuthonAward = {
  rank: Rank;
  /** The prize's own name (대상, 최우수상); "" when it is called by its rank. */
  prize: string;
  teamName: string;
  people: NamedPerson[];
};
