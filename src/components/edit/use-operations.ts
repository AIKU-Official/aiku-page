import { useRef } from "react";

import { runOp, runOps } from "@/lib/ops/client";
import { type Step, warningsOf } from "@/lib/ops/steps";

import type { EditOutcome, Question, Removal } from "./EditorPeek";

/** An operation that is asked about before it runs: a deletion, or a save nobody can take back. */
type Asked<Plan> = Pick<Question, "question" | "action"> & {
  step: Step;
  /** What comes of it: said from the operation's plan (a dry run). */
  consequence: (plan: Plan) => string;
};

/**
 * How an editor's panel saves: as a list of operations, which every editor hands to this
 * one place and which are kept together or not at all. What the database finds out of the
 * ordinary in them is said once, before anything is saved, and pressing 저장 again goes
 * ahead.
 *
 * `onSaved` reads the page again. It is called with the operations' answers, in order.
 */
export function useOperations(onSaved: (results: unknown[]) => void | Promise<void>) {
  const accepted = useRef<string[]>([]);

  /** What was not said yet of these, counted as accepted from now on: the next press goes ahead. */
  const warn = (warnings: string[]): { warning: string } | null => {
    const fresh = warnings.filter((line) => !accepted.current.includes(line));
    accepted.current = [...accepted.current, ...fresh];
    return fresh.length ? { warning: fresh.join("\n") } : null;
  };

  const save = async (steps: readonly Step[]): Promise<EditOutcome> => {
    if (!steps.length) return null;
    const answer = await runOps(steps, accepted.current);
    if (!answer.ok) return answer.message;
    const warning = warn(answer.data.warnings);
    if (warning) return warning;
    await onSaved(answer.data.results);
    return null;
  };

  /** For EditorPeek's `confirm`: what is out of the ordinary is said first, as `save` does. */
  const confirmation = <Plan>({ question, action, step, consequence }: Asked<Plan>): Question => ({
    question,
    action,
    consequence: async () => {
      const plan = await runOp<Plan>(step.name, { ...step.args, dry_run: true });
      if (!plan.ok) return { refused: plan.message };
      return warn(warningsOf(plan.data)) ?? { text: consequence(plan.data) };
    },
  });

  /** For EditorPeek's `remove`: the question before it says that too. */
  const removal = <Plan>({ question, action, step, consequence }: Asked<Plan>): Removal => ({
    question,
    action,
    consequence: async () => {
      const plan = await runOp<Plan>(step.name, { ...step.args, dry_run: true });
      if (!plan.ok) return { refused: plan.message };
      return { text: [...warningsOf(plan.data), consequence(plan.data)].join("\n") };
    },
    run: async () => {
      const result = await runOp(step.name, step.args);
      if (!result.ok) return result.message;
      await onSaved([result.data]);
      return null;
    },
  });

  return { save, confirmation, removal };
}
