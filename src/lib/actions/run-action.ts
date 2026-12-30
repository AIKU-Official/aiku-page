import "server-only";

import type { z } from "zod";

import type { Caller } from "@/lib/auth/callers";
import { ActionError, type ActionResult } from "@/lib/result";

/** An answer that also says something to whoever asked ("프로필을 저장했습니다."). */
export class Reply<T> {
  constructor(
    readonly message: string,
    readonly data: T,
  ) {}
}

type ActionOptions<Viewer> = {
  /** Whom it answers; anyone else is refused before anything runs. */
  by: Caller<Viewer>;
  /** What a failure is logged under: "profile". */
  log: string;
  /** What is said of a failure that has no words of its own. */
  failed?: string;
};

const FAILED = "요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.";

/**
 * Runs a Server Action's work for its caller. An ActionError thrown on the way is the
 * answer in its own words; anything else is logged, and told as `failed`.
 */
export async function runAction<Viewer, T>(
  { by, log, failed = FAILED }: ActionOptions<Viewer>,
  work: (viewer: Viewer) => Promise<T | Reply<T>>,
): Promise<ActionResult<T>> {
  try {
    const answer = await work(await by.identify());
    return answer instanceof Reply
      ? { ok: true, message: answer.message, data: answer.data }
      : { ok: true, message: "", data: answer };
  } catch (error) {
    if (error instanceof ActionError) return { ok: false, message: error.message };
    console.error(`[${log}]`, error);
    return { ok: false, message: failed };
  }
}

/** An action's input as its schema has it, or refused with what is wrong with it. */
export function parseInput<S extends z.ZodType>(
  schema: S,
  input: unknown,
  /** What is said instead of the schema's own words. */
  refusal?: string,
): z.output<S> {
  const parsed = schema.safeParse(input);
  if (parsed.success) return parsed.data;
  throw new ActionError(refusal ?? parsed.error.issues[0]?.message ?? "요청이 올바르지 않습니다.");
}
