import "server-only";

import type { PostgrestError } from "@supabase/supabase-js";

import { ActionError } from "@/lib/result";

type DbErrorKey = "23503" | "23505" | "23514" | "DUPLICATE_IDS" | "INCOMPLETE_IDS";
export type DbErrorMessages = Partial<Record<DbErrorKey, string>>;

/**
 * Returns the data of a Supabase result, or throws. Known database errors
 * (foreign key 23503, unique 23505, check 23514, and the reorder_items
 * exceptions) become ActionErrors with the given Korean messages.
 */
export function unwrap<T>(
  result: { data: T; error: PostgrestError | null },
  messages: DbErrorMessages = {},
): T {
  const { error } = result;
  if (error) {
    const message = messages[error.code as DbErrorKey] ?? messages[error.message as DbErrorKey];
    if (message) {
      throw new ActionError(message);
    }
    throw new Error(`${error.code}: ${error.message}`);
  }
  return result.data;
}
