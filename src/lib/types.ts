import type { AikuthonKind } from "@/lib/aikuthons/kinds";
import type { HeldPosition } from "@/lib/members/positions";
import type { NewsKind } from "@/lib/news/kinds";
import type { Rank } from "@/lib/ranks";

// App-facing content types (camelCase). Rows from Supabase are converted in
// lib/data/mappers.ts. File fields hold Storage object paths inside the
// aiku-uploads bucket; build URLs with lib/storage/file-url.ts.

export type Season = {
  id: string;
  name: string;
};

export type Project = {
  id: string;
  seasonId: string;
  /** Season name, e.g. "26-1" (legacy `period`). */
  period: string;
  title: string;
  /** Field tags without the "#", e.g. ["NLP", "LLM"]. */
  tags: string[];
  markdown: string;
  githubUrl: string | null;
  presentationPath: string | null;
  presentationName: string | null;
  imagePaths: string[];
  /** One sentence shown on the card. */
  oneLine: string;
  /** 1, 2 or 3 for projects placed at the AIKU Conference; null otherwise. */
  awardRank: Rank | null;
  /** Participants, leaders first. */
  people: ProjectPerson[];
};

export type ProjectPerson = {
  /** The roster name when matched, else the name as written in the source. */
  name: string;
  role: "leader" | "member";
  /** The roster member this person is, when matched. */
  member: ProjectPersonMember | null;
};

/** What a name card needs to show about a participant. */
export type ProjectPersonMember = {
  id: string;
  name: string;
  generation: string;
  department: string;
  grade: MemberGrade;
  /** Officer titles such as "8기 회장"; empty without one. */
  position: string;
  /** The departments the member heads or headed, shown as icons beside the name. */
  headOf: HeldPosition[];
  /** Holds the root's rights, which has an icon beside the name too. */
  isRoot: boolean;
  avatarPath: string | null;
  hasPublicProfile: boolean;
};

/** Where a paper is found besides its own page. */
export type PaperLink = "arxiv" | "huggingface" | "github" | "project";
export type PaperLinkUrls = Record<PaperLink, string | null>;

export type NewsItem = {
  id: string;
  /** The date as far as it is known (YYYY-MM-DD, YYYY-MM or YYYY), or null. */
  date: string | null;
  kind: NewsKind;
  title: string;
  /** The conference or journal of a paper, the host of an award; "" when not given. */
  venue: string;
  /** The conference alone ("CVPR" of "CVPR 2026 Highlight"); null for journals and all but papers. */
  venueName: string | null;
  summary: string;
  linkUrl: string | null;
  linkLabel: string;
  /** A paper's other links; all null for the other kinds. */
  links: PaperLinkUrls;
  /** The members who wrote or won it. */
  people: ProjectPerson[];
  /** How many more were on it who are not shown, being off the roster; 0 when not known. */
  others: number;
};

export const MEMBER_GRADES = ["junior", "senior", "ob"] as const;
export type MemberGrade = (typeof MEMBER_GRADES)[number];

export const MEMBER_GRADE_LABELS: Record<MemberGrade, string> = {
  junior: "주니어",
  senior: "시니어",
  ob: "OB",
};

export type Member = {
  id: string;
  generationId: string;
  name: string;
  /** e.g. "컴퓨터학과"; empty when unknown. */
  department: string;
  grade: MemberGrade;
  /**
   * Exempt from the automatic OB rule (generations two or more behind the
   * newest become OB in the database).
   */
  gradePinned: boolean;
  /**
   * Officer titles for display, such as "8기 회장" (several joined with ", ");
   * empty for members without one. Derived from `member_positions`.
   */
  position: string;
  /** The departments the member heads or headed, shown as icons beside the name. */
  headOf: HeldPosition[];
  /** Holds the root's rights, which has an icon beside the name too. */
  isRoot: boolean;
  /** Picture uploaded on a public profile (storage object key). */
  avatarPath: string | null;
  /** The member wrote a profile and made it public; the card opens it. */
  hasPublicProfile: boolean;
};

export type Generation = {
  id: string;
  name: string;
  members: Member[];
};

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
  organizers: ProjectPerson[];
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
  people: ProjectPerson[];
};
