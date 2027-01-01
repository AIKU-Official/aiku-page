/**
 * The five rights, by which the site, the aiku command and the MCP server decide every
 * access: one for each member, kept in the database (member_access, access.roots) and
 * changed on 운영자's 권한 page or with access.set. Safe to import anywhere; the server
 * reads a member's with AccessRepository.levelOf, the browser its own with the account.
 *
 *   external    the public site, and their own account and profile
 *   general     the members' side: the Dashboard and projects
 *   tech        everything but the members' personal records and changing the roster
 *   presidency  everything but the root's own matters
 *   root        everything
 *
 * Listed from the foot of the pyramid up: whoever has one has what every one before it gives.
 */
export const ACCESS_LEVELS = ["external", "general", "tech", "presidency", "root"] as const;
export type AccessLevel = (typeof ACCESS_LEVELS)[number];
/** Those access.set gives; the root's is handed over by the root alone (roots.transfer). */
export type GivenAccess = Exclude<AccessLevel, "root">;
export const GIVEN_ACCESS = ACCESS_LEVELS.filter((level): level is GivenAccess => level !== "root");

export const ACCESS_NAMES: Record<AccessLevel, string> = {
  external: "외부",
  general: "일반",
  tech: "기술학술부장",
  presidency: "회장단",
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
/**
 * Opens the recruiting page. While the next generation is recruited its officers have their
 * rights beside those in office, so these are 회장단 and 기술학술부장 of both.
 */
export const mayRecruit = (level: AccessLevel | null | undefined) => reaches(level, "tech");
/** An admin of the site: 운영자's pages, and every profile. */
export const isAdminLevel = (level: AccessLevel | null | undefined) => reaches(level, "presidency");
/** Kept for one generation's term, and not until it is changed. */
export const isTermLevel = (level: AccessLevel) => level !== "root" && reaches(level, "tech");
