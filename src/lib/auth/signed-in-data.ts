"use client";

import { useCallback, useEffect, useState } from "react";

import { type ActionResult, answerOf } from "@/lib/result";
import { getAuthClient } from "@/lib/supabase/auth-client";

/** The signed-in user's access token, or "" when signed out. */
export async function currentAccessToken(): Promise<string> {
  const { data } = await getAuthClient().auth.getSession();
  return data.session?.access_token ?? "";
}

export type SignedInData<T> =
  { status: "loading" } | { status: "ready"; data: T } | { status: "error"; message: string };

/** What useSignedInData keeps for the next visit, by member and name. */
const kept = new Map<string, unknown>();

/**
 * Loads data that only the signed-in member may see, through a Server Action
 * that takes their access token and works out the member itself. Starts once
 * `memberId` is known and reloads if it changes; nothing runs while it is
 * null (signed out, or not this member's page).
 *
 * With `keepAs`, a name for the data, what was loaded is kept while the tab
 * lives and shown at once on the next visit, then refreshed, so going back
 * finds the page as long as it was and its place on it.
 *
 * Answers the state, a way to set it, and `reload`, which reads the data again
 * in place (after an editor saved): what is shown stays until the new data is
 * there, and stays if it cannot be read.
 */
export function useSignedInData<T>(
  memberId: string | null | undefined,
  load: (accessToken: string) => Promise<ActionResult<T>>,
  keepAs?: string,
) {
  // Under the member's own id: another account in the same tab starts empty.
  const key = keepAs && memberId ? `${memberId} ${keepAs}` : null;
  const [{ of, state }, setOwn] = useState<{
    of: string | null | undefined;
    state: SignedInData<T>;
  }>(() => ({
    of: memberId,
    state:
      key && kept.has(key) ? { status: "ready", data: kept.get(key) as T } : { status: "loading" },
  }));
  const setState = useCallback(
    (next: SignedInData<T>) => setOwn({ of: memberId, state: next }),
    [memberId],
  );

  useEffect(() => {
    if (!memberId) return;
    let cancelled = false;
    void (async () => {
      const result = await answerOf(currentAccessToken().then(load));
      if (key && result.ok) kept.set(key, result.data);
      if (cancelled) return;
      setState(
        result.ok
          ? { status: "ready", data: result.data }
          : { status: "error", message: result.message },
      );
    })();
    return () => {
      cancelled = true;
    };
    // `load` is a Server Action reference, stable for the life of the page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [memberId]);

  const reload = useCallback(async () => {
    if (!memberId) return;
    const result = await answerOf(currentAccessToken().then(load));
    if (!result.ok) return;
    if (key) kept.set(key, result.data);
    setState({ status: "ready", data: result.data });
    // As above: `load` is stable for the life of the page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [memberId, key]);

  // Another account signed in meanwhile: what the former one saw is not theirs.
  const own: SignedInData<T> = of && memberId && of !== memberId ? { status: "loading" } : state;
  return [own, setState, reload] as const;
}
