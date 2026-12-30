import { z } from "zod";

import { POSITION_TITLES, type PositionTitle } from "./positions";

/**
 * A generation's organisation chart as positions.list answers it. What a change of it
 * takes in operations is lib/manage/org-edits.ts.
 */

export type Officers = {
  generation: number;
  positions: { title: PositionTitle; member: { id: string; name: string } }[];
};

const answer = z.object({
  generation: z.string(),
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
    positions: row.positions,
  };
}
