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
  /** They are up, as the operation answers: the form lets go of them. */
  onDone: (answer: unknown) => void;
};

type Parts<Form> = {
  /** What the editor opened with, and what is to be saved. */
  before: Form;
  form: Form;
  /** Why the form cannot be saved over what is `saved` so far (null for a new one); asked first. */
  problem?: (saved: Form | null) => string | null;
  /** Makes a new one; not run for one that is there. */
  add: Step;
  /** What `add` keeps of the form, where the rest is the steps'; all of it when not given. */
  added?: Form;
  /** What makes `saved` into the form, run under its id as one change. */
  steps: (id: string, saved: Form) => readonly Step[];
  /** The steps went through; the files are still to go up. */
  onSteps?: () => void;
  uploads?: (id: string) => readonly Upload[];
};

/**
 * How an editor saves something whose parts are kept under its own id (an AIKUTHON's
 * winners, a project's files), which one change cannot do: a new one is made first, then the
 * steps that name it run, then its files go up. When one of these is refused, what was before
 * it is kept, and the next save goes on from there: a new one is not made again, and the form,
 * which may have been changed meanwhile, is compared with what is saved by then. `onSaved` reads
 * the page again, once, whenever anything was saved; what was not stays in the form to try again.
 */
export function useSaveInParts<Added, Form>({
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
  // The form as far as it is saved; null while nothing is.
  const kept = useRef<Form | null>(null);
  const anything = useRef(false);
  const { save: run } = useOperations((results) => {
    known.current ??= idOf(results[0] as Added);
    anything.current = true;
  });

  const runParts = async (parts: Parts<Form>): Promise<EditOutcome> => {
    const { before, form, add, added = form, onSteps, uploads } = parts;
    const problem = parts.problem?.(known.current === null ? null : (kept.current ?? before));
    if (problem) return problem;
    if (known.current === null) {
      const unmade = await run([add]);
      if (unmade) return unmade;
      kept.current = added;
    }
    const own = known.current!;
    const refused = await run(parts.steps(own, kept.current ?? before));
    if (refused) return refused;
    kept.current = form;
    onSteps?.();
    for (const { step, arg, files, one, onDone } of uploads?.(own) ?? []) {
      if (!files.length) continue;
      const result = await runOpWithFiles(step.name, step.args, arg, files, one);
      if (!result.ok) return result.message;
      anything.current = true;
      onDone(result.data);
    }
    return null;
  };

  return async (parts: Parts<Form>): Promise<EditOutcome> => {
    anything.current = false;
    const outcome = await runParts(parts);
    if (anything.current) await onSaved();
    return outcome;
  };
}
