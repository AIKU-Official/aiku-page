/**
 * Officer titles. The database keeps one `member_positions` row per title
 * (a generation plus 회장, 부회장 or the head of a department); the site shows
 * them as one string such as "8기 회장", and the admin types them the same way.
 * 회장 and 부회장 are shown as a pill (SHOWN_POSITION_TITLES), the heads of the
 * departments as an icon beside the name (`headPositions`); of the heads only
 * 기술학술부장 brings rights (src/lib/members/officers.ts).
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
export const POSITION_TITLES = ["회장", "부회장", ...DEPARTMENT_HEADS] as const;
export type PositionTitle = (typeof POSITION_TITLES)[number];

/** "기획부장" → "기획부". */
export const departmentOf = (head: DepartmentHead) => head.slice(0, -1);

/** Whether a title is a department head's, worn as an icon beside the name and not as a pill. */
export const isDepartmentHead = (title: string): title is DepartmentHead =>
  (DEPARTMENT_HEADS as readonly string[]).includes(title);

/** The titles the roster, profiles and name cards write out, as a pill. */
export const SHOWN_POSITION_TITLES: readonly PositionTitle[] = ["회장", "부회장"];

export type PositionInput = {
  /** Generation name, e.g. "8기". It need not be the member's own generation. */
  generation: string;
  title: PositionTitle;
};
/** A department headed: the generation it was in, and the title. */
export type HeldPosition = { generation: string; title: DepartmentHead };

/** A `member_positions` row joined with its generation's name. */
export type PositionRow = { title: string; generations: { name: string } };

/** Selects what `formatPositions` needs; embed it in a `members` query. */
export const POSITION_SELECT = "member_positions(title, generations(name))";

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

const titleRank = (title: string) => {
  const index = POSITION_TITLES.indexOf(title as PositionTitle);
  return index === -1 ? POSITION_TITLES.length : index;
};

const byGenerationThenTitle = (a: PositionRow, b: PositionRow) =>
  generationNumber(a.generations.name) - generationNumber(b.generations.name) ||
  titleRank(a.title) - titleRank(b.title);

/** The departments a member heads or headed, earliest generation first, for `MemberSigns`. */
export function headPositions(rows: PositionRow[] | null | undefined): HeldPosition[] {
  return (rows ?? [])
    .filter((row) => isDepartmentHead(row.title))
    .sort(byGenerationThenTitle)
    .map((row) => ({ generation: row.generations.name, title: row.title as DepartmentHead }));
}

/**
 * The display value of a member's shown titles: "7기 부회장, 8기 회장",
 * earliest generation first; empty for a member without one.
 */
export function formatPositions(rows: PositionRow[] | null | undefined): string {
  return (rows ?? [])
    .filter((row) => (SHOWN_POSITION_TITLES as readonly string[]).includes(row.title))
    .sort(byGenerationThenTitle)
    .map((row) => `${row.generations.name} ${row.title}`)
    .join(", ");
}

/**
 * The joined member a name card needs (PersonName): roster facts, the public
 * profile's picture and the officer titles. Read through mapPersonMember.
 */
export const PERSON_MEMBER_SELECT =
  `members(id, name, department, grade, generations(name), member_profiles(is_public, avatar_path), ${POSITION_SELECT})` as const;
