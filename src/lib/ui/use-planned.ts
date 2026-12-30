import { useState } from "react";

type Answer<T> = { ok: true; data: T } | { ok: false; message: string };

/**
 * Something that is asked about before it is done: `ask` finds out what it would do (an
 * operation's dry run), which is `plan` while the question is open; `run` does it and then
 * calls `done`. `busy` and `error` are those of whichever came last.
 */
export function usePlanned<Plan>(done: () => void) {
  const [plan, setPlan] = useState<Plan | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const attempt = async <T>(act: () => Promise<Answer<T>>, then: (data: T) => void) => {
    setPlan(null);
    setError(null);
    setBusy(true);
    const answer = await act();
    setBusy(false);
    if (answer.ok) then(answer.data);
    else setError(answer.message);
  };

  return {
    plan,
    busy,
    error,
    ask: (look: () => Promise<Answer<Plan>>) => attempt(look, setPlan),
    run: (act: () => Promise<Answer<unknown>>) => attempt(act, done),
    cancel: () => setPlan(null),
  };
}
