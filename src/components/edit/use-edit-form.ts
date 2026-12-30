import { useEffect, useState } from "react";

import type { ActionResult } from "@/lib/actions/result";

/**
 * The fields of an editor: as they were (`before`), which a save is compared
 * with, and as they are now. A new thing starts from `fresh`; something that
 * exists is read again on opening (`load`), since a page does not show all of
 * it (people off the roster, for one). Null until it is read; `problem` says why
 * it could not be.
 */
export function useEditForm<T extends object>(
  fresh: T | null,
  load: () => Promise<ActionResult<T>>,
) {
  const [state, setState] = useState<{ before: T; form: T } | null>(
    () => fresh && { before: fresh, form: fresh },
  );
  const [problem, setProblem] = useState<string | null>(null);
  const [read] = useState(() => (fresh ? null : load));

  useEffect(() => {
    if (!read) return;
    let cancelled = false;
    void read().then((result) => {
      if (cancelled) return;
      if (result.ok) setState({ before: result.data, form: result.data });
      else setProblem(result.message);
    });
    return () => {
      cancelled = true;
    };
  }, [read]);

  const set = (change: Partial<T>) =>
    setState((now) => now && { ...now, form: { ...now.form, ...change } });
  return { before: state?.before ?? null, form: state?.form ?? null, set, problem };
}

/** What a save says while the thing is not read yet. */
export const NOT_READ = "내용을 아직 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.";

/** The arguments whose value is not what it was: what an update is given. */
export function changedArgs(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(after).filter(
      ([key, value]) => JSON.stringify(value) !== JSON.stringify(before[key]),
    ),
  );
}

/** The arguments that say something: what an add is given, empty fields left out. */
export function filledArgs(args: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(args).filter(
      ([, value]) =>
        value !== "" &&
        value !== null &&
        value !== undefined &&
        !(Array.isArray(value) && !value.length),
    ),
  );
}
