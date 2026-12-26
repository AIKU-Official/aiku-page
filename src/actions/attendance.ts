"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { adminAction } from "@/lib/actions/admin-action";
import type { ActionResult } from "@/lib/actions/result";
import { loadSheet } from "@/lib/attendance/load";
import { type Sheet, signature, STATUSES, takeArgs } from "@/lib/attendance/sheet";
import { runOperation } from "@/lib/ops/agent";
import { idSchema } from "@/lib/validators";

// The attendance sheet's writes. adminAction checks for a root, 회장 or 부회장, and
// the operations check again; each save is one entry in the change history.

const saveSchema = z.object({
  session: idSchema,
  marks: z.record(
    idSchema,
    z.object({ status: z.enum(STATUSES).nullable(), reason: z.string().max(200) }),
  ),
  /** The signature of the sheet these marks were made from; null to save over whatever is there. */
  base: z.string().nullable(),
});

/** `conflict`: somebody else saved this sheet meanwhile; nothing was written and `sheet` is theirs. */
export type SaveAnswer = { sheet: Sheet; conflict: boolean };

export async function saveAttendance(input: unknown): Promise<ActionResult<SaveAnswer>> {
  return adminAction<typeof saveSchema, SaveAnswer>(
    { schema: saveSchema, input },
    async ({ session, marks, base }, _, admin) => {
      if (base !== null) {
        const sheet = await loadSheet(admin.memberId, session);
        if (signature(sheet.marks) !== base)
          return { message: "", data: { sheet, conflict: true } };
      }
      await runOperation(admin.memberId, "attendance.take", takeArgs(session, marks));
      revalidatePath("/attendance");
      return {
        message: "",
        data: { sheet: await loadSheet(admin.memberId, session), conflict: false },
      };
    },
  );
}

/** Takes every mark off the session, so its roll can be called anew. */
export async function clearAttendance(input: unknown): Promise<ActionResult<Sheet>> {
  return adminAction({ schema: idSchema, input }, async (session, _, admin) => {
    await runOperation(admin.memberId, "attendance.clear", {
      session,
      all: true,
      include_ob: true,
    });
    revalidatePath("/attendance");
    return { message: "", data: await loadSheet(admin.memberId, session) };
  });
}
