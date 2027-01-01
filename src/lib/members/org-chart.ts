import { z } from "zod";

import { POSITION_TITLES, type PositionTitle } from "./positions";

/**
 * A generation's organisation chart as positions.list answers it. What a change of it
 * takes in operations is lib/manage/org-edits.ts.
 */

export type Officers = {
  generation: number;
  /** The generation after the one in office, once its recruiting round is registered. */
  next: number | null;
  /** From when its officers have their rights beside the one before, and from when alone; null while undecided. */
  sharedRightsDay: string | null;
  handoverDay: string | null;
  positions: { title: PositionTitle; member: { id: string; name: string } }[];
};

const answer = z.object({
  generation: z.string(),
  next_generation: z.string().nullable(),
  shared_rights_day: z.string().nullable(),
  handover_day: z.string().nullable(),
  positions: z.array(
    z.object({
      title: z.enum(POSITION_TITLES),
      member: z.object({ id: z.string(), name: z.string() }),
    }),
  ),
});

export function readOfficers(data: unknown): Officers {
  const row = answer.parse(data);
  return {
    generation: parseInt(row.generation, 10),
    next: row.next_generation ? parseInt(row.next_generation, 10) : null,
    sharedRightsDay: row.shared_rights_day,
    handoverDay: row.handover_day,
    positions: row.positions,
  };
}

/** The generation in office, and the one each of its positions passes to; null until that is known. */
export type Handover = { office: Officers; next: Officers | null };

/** Who holds a position. */
export const heldBy = (officers: Officers | null, title: PositionTitle) =>
  (officers?.positions ?? []).filter((row) => row.title === title).map((row) => row.member);
