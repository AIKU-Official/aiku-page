import { z } from "zod";

import { ACCESS_LEVELS, type AccessLevel, isTermLevel } from "@/lib/access/rights";

import { POSITION_TITLES } from "./positions";

/** Members with their rights and positions, as access.list answers them, and what the two say of each other. */

const holder = z.object({
  id: z.string(),
  name: z.string(),
  /** "7기". */
  generation: z.string(),
  level: z.enum(ACCESS_LEVELS),
  /** "8기": the generation whose term the right belongs to; null for one of no term. */
  term: z.string().nullable(),
  /** Given beforehand for the next generation's term, and not theirs before its shared_rights_day. */
  next_level: z.enum(ACCESS_LEVELS).nullable(),
  /** Every position they hold, held or are named for, the newest generation's first. */
  positions: z.array(z.object({ generation: z.string(), title: z.enum(POSITION_TITLES) })),
});
export type AccessHolder = z.infer<typeof holder>;

export const readAccess = (data: unknown): AccessHolder[] =>
  z.object({ members: z.array(holder) }).parse(data).members;

/** The positions a right comes with (public.positions in the database). */
const USUAL_TITLES: Partial<Record<AccessLevel, readonly string[]>> = {
  presidency: ["회장", "부회장"],
  tech: ["기술학술부장"],
};

/** The right given together with a position; null for the positions that bring none. */
export const accessOfTitle = (title: string): AccessLevel | null =>
  ACCESS_LEVELS.find((level) => USUAL_TITLES[level]?.includes(title)) ?? null;

/**
 * The right a member has that their position does not already tell, for the icon beside
 * their name on 운영자's roster; null for none.
 */
export function accessApart({ level, term, positions }: AccessHolder): AccessLevel | null {
  if (level === "root") return level;
  if (!isTermLevel(level)) return null;
  return positions.some(
    ({ generation, title }) => generation === term && USUAL_TITLES[level]?.includes(title),
  )
    ? null
    : level;
}
