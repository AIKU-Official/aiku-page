/**
 * Officer titles. The database keeps one `member_positions` row per title
 * (a generation plus 회장, 부회장, the head of a department or a member of one, 부원,
 * whom only 운영자's organisation chart shows); the site shows
 * them as one string such as "8기 회장", and the admin types them the same way.
 * 회장 and 부회장 are shown as a pill (SHOWN_POSITION_TITLES), the heads of the
 * departments as an icon beside the name (`headPositions`). A position gives no
 * access by itself: that is a member's right (src/lib/members/access.ts).
 */

/** The heads of the society's five departments, in its own order. */
export const DEPARTMENT_HEADS = [
  "기획부장",
  "재정총무부장",
  "대외협력부장",
  "홍보전략부장",
  "기술학술부장",
] as const;
export type DepartmentHead = (typeof DEPARTMENT_HEADS)[number];
/** The members of the same departments. */
export const DEPARTMENT_MEMBERS = [
  "기획부원",
  "재정총무부원",
  "대외협력부원",
  "홍보전략부원",
  "기술학술부원",
] as const;
export type DepartmentMember = (typeof DEPARTMENT_MEMBERS)[number];
export const POSITION_TITLES = [
  "회장",
  "부회장",
  ...DEPARTMENT_HEADS,
  ...DEPARTMENT_MEMBERS,
] as const;
export type PositionTitle = (typeof POSITION_TITLES)[number];

/** "기획부장" → "기획부". */
export const departmentOf = (head: DepartmentHead) => head.slice(0, -1);

/** Whether a title is a department head's, worn as an icon beside the name and not as a pill. */
export const isDepartmentHead = (title: string): title is DepartmentHead =>
  (DEPARTMENT_HEADS as readonly string[]).includes(title);

/** Whether a title is a department member's, held by several at a time. */
export const isDepartmentMember = (title: string): title is DepartmentMember =>
  (DEPARTMENT_MEMBERS as readonly string[]).includes(title);

/** "기획부장" → "기획부원". */
export const membersOf = (head: DepartmentHead) => `${departmentOf(head)}원` as DepartmentMember;

/** The titles the roster, profiles and name cards write out, as a pill. */
export const SHOWN_POSITION_TITLES: readonly PositionTitle[] = ["회장", "부회장"];

export type PositionInput = {
  /** Generation name, e.g. "8기". It need not be the member's own generation. */
  generation: string;
  title: PositionTitle;
};
/** A department headed: the generation it was in, and the title. */
export type HeldPosition = { generation: string; title: DepartmentHead };

/** A `shown_positions` row joined with its generation's name; a view's columns are typed nullable. */
export type PositionRow = { title: string | null; generations: { name: string } | null };

/**
 * Selects what `formatPositions` needs; embed it in a `members` query. The view leaves out
 * the members of departments, and a generation's officers until it takes office.
 */
export const POSITION_SELECT = "shown_positions(title, generations(name))";

export const POSITION_FORMAT_MESSAGE =
  '직책은 "8기 회장", "8기 기획부장"처럼 기수와 직책으로 입력하세요. 여러 개는 쉼표로 구분합니다.';

const POSITION_PATTERN = new RegExp(`^(\\d+기)\\s*(${POSITION_TITLES.join("|")})$`);

/**
 * Reads the admin's 직책 input: "8기 회장", several separated by commas, or
 * empty for none. Returns null when any part is not a generation and a title.
 */
export function parsePositions(input: string): PositionInput[] | null {
  const positions = new Map<string, PositionInput>();
  for (const part of input.split(",")) {
    const value = part.trim();
    if (!value) continue;
    const match = POSITION_PATTERN.exec(value);
    if (!match) return null;
    const position = { generation: match[1], title: match[2] as PositionTitle };
    positions.set(`${position.generation} ${position.title}`, position);
  }
  return [...positions.values()];
}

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
    .flatMap(({ title, generations }) =>
      generations && (titles as readonly (string | null)[]).includes(title)
        ? [{ generation: generations.name, title: title as Title }]
        : [],
    )
    .sort(
      (a, b) =>
        generationNumber(a.generation) - generationNumber(b.generation) ||
        POSITION_TITLES.indexOf(a.title) - POSITION_TITLES.indexOf(b.title),
    );

/** The departments a member heads or headed, for `MemberSigns`. */
export const headPositions = (rows: PositionRow[] | null | undefined): HeldPosition[] =>
  heldAs(rows, DEPARTMENT_HEADS);

/**
 * The display value of a member's shown titles: "7기 부회장, 8기 회장"; empty for a
 * member without one.
 */
export const formatPositions = (rows: PositionRow[] | null | undefined): string =>
  heldAs(rows, SHOWN_POSITION_TITLES)
    .map(({ generation, title }) => `${generation} ${title}`)
    .join(", ");

/**
 * What a name card needs of a member (PersonName): roster facts, the public
 * profile's picture and the officer titles. Read through mapPersonMember.
 */
export const PERSON_MEMBER_COLUMNS =
  `id, name, department, grade, generations(name), member_profiles(is_public, avatar_path), ${POSITION_SELECT}` as const;

/** The same of a joined member. */
export const PERSON_MEMBER_SELECT = `members(${PERSON_MEMBER_COLUMNS})` as const;
