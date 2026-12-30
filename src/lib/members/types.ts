import type { HeldPosition } from "@/lib/members/positions";
import type { RosterGrade } from "@/lib/members/grades";

export type NamedPerson = {
  /** The roster name when matched, else the name as written in the source. */
  name: string;
  role: "lead" | "member";
  /** The roster member this person is, when matched. */
  member: PersonMember | null;
};

/** What a name card needs to show about a participant. */
export type PersonMember = {
  id: string;
  name: string;
  generation: string;
  department: string;
  grade: MemberGrade;
  /** Officer titles such as "8기 회장"; empty without one. */
  position: string;
  /** The departments the member leads or led, shown as icons beside the name. */
  leadOf: HeldPosition[];
  /** Holds the root's rights, which has an icon beside the name too. */
  isRoot: boolean;
  avatarPath: string | null;
  hasPublicProfile: boolean;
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
  /** The departments the member leads or led, shown as icons beside the name. */
  leadOf: HeldPosition[];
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

/** A roster member as the officers keep them, with the grade as stored. */
export type RosterEntry = {
  id: string;
  name: string;
  department: string;
  grade: RosterGrade;
  generation: number;
};
