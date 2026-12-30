// What an action answers with, and the error whose words are meant for whoever asked.
// Safe to import anywhere.

export type ActionResult<T = undefined> =
  { ok: true; message: string; data: T } | { ok: false; message: string };

/** A refusal: its message is safe and meant to be shown to whoever asked. */
export class ActionError extends Error {}
