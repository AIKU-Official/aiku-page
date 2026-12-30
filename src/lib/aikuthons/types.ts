import type { AikuthonKind } from "@/lib/aikuthons/kinds";
import { type NamedPerson } from "@/lib/members/types";
import type { Rank } from "@/lib/ranks";

/** One AIKUTHON, or a joint datathon held with another society. */
export type Aikuthon = {
  id: string;
  /** Edition number; null for a joint datathon without one. */
  edition: number | null;
  /** A regular edition, one for 주니어 (JUNIORTHON), or one held with other societies. */
  kind: AikuthonKind;
  format: "datathon" | "hackathon";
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
  awards: AikuthonAward[];
  /** The people who ran it, in their stored order; empty when not recorded. */
  organizers: NamedPerson[];
};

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
