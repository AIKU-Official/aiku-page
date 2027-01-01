/**
 * Officer titles. The database keeps what each is in `positions` and one
 * `member_positions` row per title somebody holds (a generation plus 회장, 부회장, the lead of a department or a member of one, 부원,
 * whom only 운영자's organisation chart shows); the site shows
 * them as one string such as "8기 회장".
 * 회장 and 부회장 are shown as a pill (SHOWN_POSITION_TITLES), the leads of the
 * departments as an icon beside the name (`leadPositions`). A position gives no
 * access by itself: that is a member's right (src/lib/access/rights.ts).
 */

/** The leads of the society's five departments, in its own order. */
export const DEPARTMENT_LEADS = [
  "기획집행부장",
  "재정총무부장",
  "대외협력부장",
  "홍보전략부장",
  "기술학술부장",
] as const;
export type DepartmentLead = (typeof DEPARTMENT_LEADS)[number];
/** The members of the same departments. */
export const DEPARTMENT_MEMBERS = [
  "기획집행부원",
  "재정총무부원",
  "대외협력부원",
  "홍보전략부원",
  "기술학술부원",
] as const;
export type DepartmentMember = (typeof DEPARTMENT_MEMBERS)[number];
export const POSITION_TITLES = [
  "회장",
  "부회장",
  ...DEPARTMENT_LEADS,
  ...DEPARTMENT_MEMBERS,
] as const;
export type PositionTitle = (typeof POSITION_TITLES)[number];

/** What commands call each position; with its generation, positionCode. */
export const POSITION_CODES: Record<PositionTitle, string> = {
  회장: "president",
  부회장: "vice_president",
  기획집행부장: "planning_lead",
  재정총무부장: "finance_lead",
  대외협력부장: "relations_lead",
  홍보전략부장: "publicity_lead",
  기술학술부장: "tech_lead",
  기획집행부원: "planning_member",
  재정총무부원: "finance_member",
  대외협력부원: "relations_member",
  홍보전략부원: "publicity_member",
  기술학술부원: "tech_member",
};

/**
 * A position with the generation that holds it, as the operations answer it, whether that
 * generation is in office, was before or is the next one.
 */
export type HeldPosition<Title extends PositionTitle = PositionTitle> = {
  /** "8기". */
  generation: string;
  title: Title;
};
/** "8기 회장". */
export const positionLabel = ({ generation, title }: HeldPosition) => `${generation} ${title}`;
/** president:8, the `title` by which positions.set and positions.remove name it. */
export const positionCode = (title: PositionTitle, generation: number) =>
  `${POSITION_CODES[title]}:${generation}`;

/** "기획집행부장" → "기획집행부". */
export const departmentOf = (lead: DepartmentLead) => lead.slice(0, -1);

/** Whether a title is a department lead's, worn as an icon beside the name and not as a pill. */
export const isDepartmentLead = (title: string): title is DepartmentLead =>
  (DEPARTMENT_LEADS as readonly string[]).includes(title);

/** Whether a title is a department member's, held by several at a time. */
export const isDepartmentMember = (title: string): title is DepartmentMember =>
  (DEPARTMENT_MEMBERS as readonly string[]).includes(title);

/** "기획집행부장" → "기획집행부원". */
export const membersOf = (lead: DepartmentLead) => `${departmentOf(lead)}원` as DepartmentMember;

/** The titles the roster, profiles and name cards write out, as a pill; the highest first. */
export const SHOWN_POSITION_TITLES: readonly PositionTitle[] = ["회장", "부회장"];

/** A `public_positions` row, "9기" and "회장"; a view's columns are typed nullable. */
export type PositionRow = { title: string | null; generation: string | null };

/**
 * Selects what `formatPositions` needs; embed it in a `members` query. The view leaves out
 * the members of departments, and a generation's officers until its shared_rights_day, from
 * which they have their rights beside the generation in office.
 */
export const POSITION_SELECT = "public_positions(title, generation)";

const generationNumber = (name: string) => {
  const match = /^(\d+)/.exec(name);
  return match ? Number(match[1]) : Number.MAX_SAFE_INTEGER;
};

/** The rows whose title is one of `titles`, earliest generation first. */
const heldAs = <Title extends PositionTitle>(
  rows: PositionRow[] | null | undefined,
  titles: readonly Title[],
) =>
  (rows ?? [])
    .flatMap(({ title, generation }) =>
      generation && (titles as readonly (string | null)[]).includes(title)
        ? [{ generation, title: title as Title }]
        : [],
    )
    .sort(
      (a, b) =>
        generationNumber(a.generation) - generationNumber(b.generation) ||
        POSITION_TITLES.indexOf(a.title) - POSITION_TITLES.indexOf(b.title),
    );

/** The departments a member leads or led, for `MemberSigns`. */
export const leadPositions = (
  rows: PositionRow[] | null | undefined,
): HeldPosition<DepartmentLead>[] => heldAs(rows, DEPARTMENT_LEADS);

/**
 * The display value of a member's shown titles: "7기 부회장, 8기 회장"; empty for a
 * member without one.
 */
export const formatPositions = (rows: PositionRow[] | null | undefined): string =>
  heldAs(rows, SHOWN_POSITION_TITLES).map(positionLabel).join(", ");

/**
 * The highest of the titles a display value names, by which the pill and the card are
 * coloured: 회장 for "7기 부회장, 8기 회장"; null without one.
 */
export const highestTitle = (position: string): PositionTitle | null =>
  SHOWN_POSITION_TITLES.find((title) => position.split(/[\s,]+/).includes(title)) ?? null;

/**
 * What a name card needs of a member (PersonName): roster facts, the public
 * profile's picture and the officer titles. Read through mapPersonMember.
 */
export const PERSON_MEMBER_COLUMNS =
  `id, name, department, grade, generations(name), member_profiles(is_public, avatar_path), ${POSITION_SELECT}` as const;

/** The same of a joined member. */
export const PERSON_MEMBER_SELECT = `members(${PERSON_MEMBER_COLUMNS})` as const;
