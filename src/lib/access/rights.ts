import { z } from "zod";

/**
 * The six rights, by which the site, the aiku command and the MCP server decide every
 * access: one for each member, kept in the database (member_access, access.roots) and
 * changed on 운영자's 권한 page or with access.set. Safe to import anywhere; the server
 * reads a member's with AccessRepository.levelOf, the browser its own with the account.
 *
 *   external    the public site, and their own account and profile
 *   general     the members' side: the Dashboard and projects
 *   recruiting  general, and the recruiting rounds
 *   tech        everything but the members' personal records and changing the roster
 *   presidency  everything but the root's own matters
 *   root        everything
 *
 * Listed from the foot of the pyramid up: whoever has one has what every one before it gives.
 */
export const ACCESS_LEVELS = [
  "external",
  "general",
  "recruiting",
  "tech",
  "presidency",
  "root",
] as const;
export type AccessLevel = (typeof ACCESS_LEVELS)[number];
/** Those access.set gives; the root's is handed over by the root alone (roots.transfer). */
export type GivenAccess = Exclude<AccessLevel, "root">;
/** In the order the society names them. */
export const GIVEN_ACCESS: readonly GivenAccess[] = [
  "external",
  "general",
  "tech",
  "presidency",
  "recruiting",
];

export const ACCESS_NAMES: Record<AccessLevel, string> = {
  external: "외부",
  general: "일반",
  tech: "기학부장",
  presidency: "회장단",
  recruiting: "리크루팅",
  root: "루트",
};
/** "회장단 권한". */
export const accessLabel = (level: AccessLevel) => `${ACCESS_NAMES[level]} 권한`;

export const isAccessLevel = (value: unknown): value is AccessLevel =>
  (ACCESS_LEVELS as readonly unknown[]).includes(value);

const reaches = (level: AccessLevel | null | undefined, least: AccessLevel) =>
  Boolean(level) && ACCESS_LEVELS.indexOf(level!) >= ACCESS_LEVELS.indexOf(least);

/** Opens the members' side: the Dashboard, projects and their files. Everyone but 외부. */
export const isInsider = (level: AccessLevel | null | undefined) => reaches(level, "general");
/** Opens the recruiting page. */
export const mayRecruit = (level: AccessLevel | null | undefined) => reaches(level, "recruiting");
/** An admin of the site: 운영자's pages, and every profile. */
export const isAdminLevel = (level: AccessLevel | null | undefined) => reaches(level, "presidency");
/** Kept for one generation's term, and not until it is changed. */
export const isTermLevel = (level: AccessLevel) => level !== "root" && reaches(level, "recruiting");

const holder = z.object({
  id: z.string(),
  name: z.string(),
  /** "7기". */
  generation: z.string(),
  level: z.enum(ACCESS_LEVELS),
  /** Theirs from the day the next generation takes office, given beforehand. */
  next_level: z.enum(ACCESS_LEVELS).nullable(),
  /** Positions held in the generation in office. */
  titles: z.array(z.string()),
});
export type AccessHolder = z.infer<typeof holder>;

export const readAccess = (data: unknown): AccessHolder[] =>
  z.object({ members: z.array(holder) }).parse(data).members;

/** The positions a right comes with (ops.title_level). */
const USUAL_TITLES: Partial<Record<AccessLevel, readonly string[]>> = {
  presidency: ["회장", "부회장"],
  tech: ["기술학술부장"],
};

/** The right given together with a position; null for the positions that bring none. */
export const accessOfTitle = (title: string): AccessLevel | null =>
  ACCESS_LEVELS.find((level) => USUAL_TITLES[level]?.includes(title)) ?? null;

/**
 * The right a member has that their position does not already tell, for the icon beside
 * their name on 운영자's roster; null for none. What the next generation was given is
 * not told either: its officers are named on no page.
 */
export function accessApart({ level, next_level, titles }: AccessHolder): AccessLevel | null {
  if (level === "root") return level;
  if (!mayRecruit(level) || (level === "recruiting" && next_level)) return null;
  return USUAL_TITLES[level]?.some((title) => titles.includes(title)) ? null : level;
}
