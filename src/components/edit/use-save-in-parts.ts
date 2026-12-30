import { useRef } from "react";

import { runOpWithFiles } from "@/lib/ops/client";
import type { Step } from "@/lib/ops/steps";

import type { EditOutcome } from "./EditorPeek";
import { useOperations } from "./use-operations";

/** Files picked in a form, which one argument of an operation takes. */
type Upload = {
  step: Step;
  arg: string;
  files: File[];
  /** The argument takes a single file. */
  one?: boolean;
  /** They are up: the form lets go of them. */
  onDone: () => void;
};

type Parts = {
  /** Makes a new one; not run for one that is there. */
  add: Step;
  /** What is run under its id, as one change; `made` says that `add` has just run. */
  steps: (id: string, made: boolean) => readonly Step[];
  /** The steps went through; the files are still to go up. */
  onSteps?: () => void;
  uploads?: (id: string) => readonly Upload[];
};

/**
 * How an editor saves something whose parts are kept under its own id (an AIKUTHON's
 * winners, a project's files), which one change cannot do: a new one is made first, then the
 * steps that name it run, then its files go up. When one of these is refused, what was before
 * it is kept, and the next save goes on from there: a new one is not made again, nor a step
 * run twice. `onSaved` reads the page again, once, whenever anything was saved; what was not
 * stays in the form to try again.
 */
export function useSaveInParts<Added>({
  id,
  idOf,
  onSaved,
}: {
  /** Of the one that is there; null for a new one. */
  id: string | null;
  /** Its id in what `add` answers with. */
  idOf: (added: Added) => string;
  onSaved: () => void | Promise<void>;
}) {
  const known = useRef(id);
  const done = useRef(new Set<string>());
  const saved = useRef(false);
  const { save: run } = useOperations((results) => {
    known.current ??= idOf(results[0] as Added);
    saved.current = true;
  });

  const runParts = async ({ add, steps, onSteps, uploads }: Parts): Promise<EditOutcome> => {
    const isNew = known.current === null;
    const unmade = isNew ? await run([add]) : null;
    if (unmade) return unmade;
    const own = known.current!;
    const left = steps(own, isNew).filter((step) => !done.current.has(JSON.stringify(step)));
    const refused = await run(left);
    if (refused) return refused;
    for (const step of left) done.current.add(JSON.stringify(step));
    onSteps?.();
    for (const { step, arg, files, one, onDone } of uploads?.(own) ?? []) {
      if (!files.length) continue;
      const result = await runOpWithFiles(step.name, step.args, arg, files, one);
      if (!result.ok) return result.message;
      saved.current = true;
      onDone();
    }
    return null;
  };

  return async (parts: Parts): Promise<EditOutcome> => {
    saved.current = false;
    const outcome = await runParts(parts);
    if (saved.current) await onSaved();
    return outcome;
  };
}
