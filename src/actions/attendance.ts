"use server";

import { z } from "zod";

import { adminAction } from "@/lib/actions/admin-action";
import { AttendanceRepository } from "@/lib/attendance/repository";
import { type SaveAnswer, type Sheet, STATUSES } from "@/lib/attendance/sheet";
import type { ActionResult } from "@/lib/result";
import { idSchema } from "@/lib/validation";

// The attendance sheet's writes. adminAction checks for a root, 회장 or 부회장, and
// the operations check again.

const saveSchema = z.object({
  session: idSchema,
  marks: z.record(
    idSchema,
    z.object({ status: z.enum(STATUSES).nullable(), reason: z.string().max(200) }),
  ),
  /** The signature of the sheet these marks were made from; null to save over whatever is there. */
  base: z.string().nullable(),
});

export async function saveAttendance(input: unknown): Promise<ActionResult<SaveAnswer>> {
  return adminAction(
    { schema: saveSchema, input, revalidate: [] },
    ({ session, marks, base }, admin) =>
      new AttendanceRepository().take(admin.memberId, session, marks, base),
  );
}

/** Takes the mark off everyone on the sheet, so the roll can be called anew. */
export async function clearAttendance(input: unknown): Promise<ActionResult<Sheet>> {
  return adminAction({ schema: idSchema, input, revalidate: [] }, async (session, admin) => {
    const { sheet } = await new AttendanceRepository().take(admin.memberId, session, {});
    return sheet;
  });
}
