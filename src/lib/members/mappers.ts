import { formatPositions, leadPositions, type PositionRow } from "@/lib/members/positions";
import type { Tables } from "@/lib/supabase/database.types";

import { type Member, MEMBER_GRADES, type MemberGrade, type PersonMember } from "./types";

/** A roster member joined to a project participant or an award winner. */
export type PersonMemberRow = Pick<Tables<"members">, "id" | "name" | "department" | "grade"> & {
  generations: { name: string };
  shown_positions: PositionRow[];
  member_profiles: Pick<Tables<"member_profiles">, "is_public" | "avatar_path"> | null;
};

/**
 * The people a page shows: only those on the roster (Members). Plain names, such as
 * people from other societies or members who withdrew, stay in the record but are
 * never shown, whether they are participants, winners, organizers or speakers.
 */
export const onRoster = <T extends { members: unknown }>(rows: readonly T[]): T[] =>
  rows.filter((row) => row.members !== null);

/** The members who hold the root's rights (AccessRepository.roots), which the mappers mark. */
export type Roots = ReadonlySet<string>;

/** What a name card needs, from the joined member; null when the name is not on the roster. */
export function mapPersonMember(member: PersonMemberRow | null, roots: Roots): PersonMember | null {
  if (!member) return null;
  // Visitors can read public profiles only, so a private one arrives as null.
  const profile = member.member_profiles?.is_public ? member.member_profiles : null;
  return {
    id: member.id,
    name: member.name,
    generation: member.generations.name,
    department: member.department,
    grade: toGrade(member.grade),
    position: formatPositions(member.shown_positions),
    leadOf: leadPositions(member.shown_positions),
    isRoot: roots.has(member.id),
    avatarPath: profile?.avatar_path ?? null,
    hasPublicProfile: Boolean(profile),
  };
}

/** The grade as the public site shows it: 활동 OB is OB there. */
export const toGrade = (value: string): MemberGrade =>
  MEMBER_GRADES.includes(value as MemberGrade) ? (value as MemberGrade) : "ob";

type PublicProfile = Pick<Tables<"member_profiles">, "is_public" | "avatar_path">;

/**
 * `member_profiles` and `shown_positions` are present only when the query
 * joined them. Visitors can read public profiles only.
 */
export const mapMember = (
  row: Tables<"members"> & {
    member_profiles?: PublicProfile | null;
    shown_positions?: PositionRow[];
  },
  roots: Roots,
): Member => {
  const profile = row.member_profiles?.is_public ? row.member_profiles : null;
  return {
    id: row.id,
    generationId: row.generation_id,
    name: row.name,
    department: row.department,
    grade: toGrade(row.grade),
    gradePinned: row.grade_pinned,
    position: formatPositions(row.shown_positions),
    leadOf: leadPositions(row.shown_positions),
    isRoot: roots.has(row.id),
    avatarPath: profile?.avatar_path ?? null,
    hasPublicProfile: Boolean(profile),
  };
};

/** A person on an AIKUTHON (a winner or an organizer) or in the news, with the roster member when linked. */
export type EventPersonRow = { name: string; sort_order: number; members: PersonMemberRow | null };

/** Those of them on the roster, in their stored order. */
export const eventPeople = (rows: EventPersonRow[], roots: Roots) =>
  onRoster(rows)
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((person) => ({
      name: person.members?.name ?? person.name,
      role: "member" as const,
      member: mapPersonMember(person.members, roots),
    }));
