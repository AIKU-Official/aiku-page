import type { OperationName } from "./names";

/**
 * One operation as an editor asks for it: what `aiku <area> <action>` takes. An editor's
 * save is a list of them, which the database runs as one change (ops.run_steps, reached
 * with useOperations): all of them are kept, or none.
 */
export type Step = { name: OperationName; args: Record<string, unknown> };

/** What running some steps came to. */
export type StepsAnswer = {
  /** The steps' answers in order; none while there are `warnings`. */
  results: unknown[];
  /**
   * What the database finds out of the ordinary in what comes out of them (a right that
   * does not fit the position, a position left vacant) and was not accepted yet: nothing was kept.
   */
  warnings: string[];
};

/** The `warnings` of an operation's answer, which every write may carry (ops.finish_write). */
export function warningsOf(answer: unknown): string[] {
  const { warnings } = (answer ?? {}) as { warnings?: unknown };
  return Array.isArray(warnings) ? warnings.filter((line) => typeof line === "string") : [];
}
