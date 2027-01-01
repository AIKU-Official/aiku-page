import { ROSTER_GRADE_LABELS } from "@/lib/members/grades";
import type { Step } from "@/lib/ops/steps";

import type { Transition } from "./transition";

/**
 * The list of who joins with the next generation, as the table it is typed in: a person a
 * row, with rows added and taken away, and cells pasted from a spreadsheet. Pure.
 */
export type NewMember = Omit<Transition["new_members"][number], "carried_out">;
export type NewMemberColumn = "name" | "department";

/** What one may be accepted as. */
export const ENTRY_GRADES = ["junior", "senior"] as const satisfies NewMember["grade"][];

const EMPTY: NewMember = { name: "", department: "", grade: "junior" };
/** How many rows an empty list opens with. */
const ROWS = 3;

const isEmpty = ({ name, department }: NewMember) => !name.trim() && !department.trim();

/** Those planned already, or a few empty rows to begin with. */
export const openingRows = (members: readonly NewMember[]): NewMember[] =>
  members.length
    ? members.map(({ name, department, grade }) => ({ name, department, grade }))
    : Array.from({ length: ROWS }, () => EMPTY);

export const changeRow = (rows: readonly NewMember[], at: number, part: Partial<NewMember>) =>
  rows.map((row, index) => (index === at ? { ...row, ...part } : row));

export const addRow = (rows: readonly NewMember[]) => [...rows, EMPTY];

/** One row less; the last one left is emptied instead. */
export const removeRow = (rows: readonly NewMember[], at: number) =>
  rows.length > 1 ? rows.filter((_, index) => index !== at) : [EMPTY];

/** The rows that say something, as they are saved. */
export const typedRows = (rows: readonly NewMember[]) =>
  rows
    .filter((row) => !isEmpty(row))
    .map(({ name, department, grade }) => ({
      name: name.trim(),
      department: department.trim(),
      grade,
    }));

/** Saving the list: nothing where it says what it said. */
export const memberSteps = (before: readonly NewMember[], rows: readonly NewMember[]): Step[] => {
  const typed = typedRows(rows);
  return JSON.stringify(typed) === JSON.stringify(typedRows(openingRows(before)))
    ? []
    : [{ name: "transition.members_set", args: { rows: typed } }];
};

/** The first row, counted from 1, with a department and nobody's name; 0 for none. */
export const namelessRow = (rows: readonly NewMember[]) =>
  rows.findIndex((row) => !isEmpty(row) && !row.name.trim()) + 1;

const gradeOf = (word: string | undefined): NewMember["grade"] | null =>
  ENTRY_GRADES.find(
    (grade) => word?.toLowerCase() === grade || word === ROSTER_GRADE_LABELS[grade],
  ) ?? null;

/**
 * The table with what was pasted in a cell: cells of a spreadsheet fill the rows from that
 * one down, and a list as text ("홍길동, 컴퓨터학과, 시니어") is read the same. Null for a
 * plain word, which the field takes by itself.
 */
export function pasted(
  rows: readonly NewMember[],
  at: number,
  column: NewMemberColumn,
  text: string,
): NewMember[] | null {
  const lines = text.replace(/\r/g, "").replace(/\n+$/, "").split("\n");
  const separator = text.includes("\t") ? "\t" : column === "name" ? "," : null;
  if (lines.length === 1 && !(separator && text.includes(separator))) return null;

  const parts = lines
    .map((line) => (separator ? line.split(separator) : [line]).map((cell) => cell.trim()))
    // An empty line between names is nobody; in a column of departments it is one without.
    .filter((cells) => column === "department" || cells[0])
    .filter((cells) => cells[0] !== "이름" && cells[0] !== "학과")
    .map((cells): Partial<NewMember> => {
      const said = column === "name" ? cells.slice(1).filter(Boolean) : cells.filter(Boolean);
      const grade = gradeOf(said.at(-1));
      const department = (grade ? said.slice(0, -1) : said).join(", ");
      return {
        ...(column === "name" ? { name: cells[0] } : {}),
        ...(column === "department" || department ? { department } : {}),
        ...(grade ? { grade } : {}),
      };
    });
  const length = Math.max(rows.length, at + parts.length);
  return Array.from({ length }, (_, index) => ({
    ...(rows[index] ?? EMPTY),
    ...parts[index - at],
  }));
}
