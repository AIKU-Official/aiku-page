import "server-only";

import { revalidatePath } from "next/cache";
import type { z } from "zod";

import { Admin, Root } from "@/lib/auth/callers";
import type { AdminSession } from "@/lib/auth/session";
import { type ContentKind, revalidateContent } from "@/lib/cache/content-paths";
import type { ActionResult } from "@/lib/result";

import { parseInput, type Reply, runAction } from "./run-action";

type AdminActionOptions<S extends z.ZodType> = {
  schema: S;
  input: unknown;
  /** Only for roots: what reads or writes the database's tables as they are. */
  root?: boolean;
  /** Public pages to refresh after a successful change; left out by what only reads. */
  revalidate?: readonly ContentKind[];
};

/**
 * An admin's Server Action: checks who is asking and what they sent, runs the change,
 * and refreshes the pages it shows on.
 */
export function adminAction<S extends z.ZodType, T>(
  { schema, input, root = false, revalidate }: AdminActionOptions<S>,
  run: (data: z.output<S>, session: AdminSession) => Promise<T | Reply<T>>,
): Promise<ActionResult<T>> {
  return runAction({ by: root ? new Root() : new Admin(), log: "admin action" }, async (admin) => {
    const answer = await run(parseInput(schema, input), admin);
    if (!revalidate) return answer;
    revalidateContent(revalidate);
    // Re-render the admins' own pages in the same response.
    revalidatePath("/admin");
    revalidatePath("/manage", "layout");
    return answer;
  });
}
