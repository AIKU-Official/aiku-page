// What an action answers with, and the error whose words are meant for whoever asked.
// Safe to import anywhere.

export type ActionResult<T = undefined> =
  { ok: true; message: string; data: T } | { ok: false; message: string };

/** A refusal: its message is safe and meant to be shown to whoever asked. */
export class ActionError extends Error {}

/** Said when the server did not answer at all. */
export const OFFLINE = "서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.";

/**
 * What a Server Action answered, for the browser: a call rejects when the connection drops,
 * and whoever waits for it is told so like of any other refusal instead of waiting for ever.
 */
export async function answerOf<T>(call: Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  try {
    return await call;
  } catch {
    return { ok: false, message: OFFLINE };
  }
}
