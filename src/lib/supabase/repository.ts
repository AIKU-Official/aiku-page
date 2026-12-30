import "server-only";

import type { PostgrestError } from "@supabase/supabase-js";

import { createAdminClient } from "./admin-client";
import { createPublicClient } from "./public-client";
import { unwrap } from "./unwrap";

/** A connection to the database, by whichever rights it was opened. */
export type Db = ReturnType<typeof createAdminClient>;

/**
 * Where the site's queries live: one class for each domain's tables, whose methods
 * answer in the domain's own types. It reads with the server's rights, past Row Level
 * Security, so whoever calls it has made sure of who is asking (src/lib/actions). No
 * page, action or component asks the database by itself.
 */
export abstract class Repository {
  constructor(protected readonly db: Db = createAdminClient()) {}

  /** The rows of an answer, or the database's error thrown. */
  protected rows<Row>(answer: { data: Row[] | null; error: PostgrestError | null }): Row[] {
    return unwrap(answer) ?? [];
  }
}

/**
 * A repository of what anyone may see: it reads with a visitor's rights, so Row Level
 * Security keeps back whatever is not public, whatever the query asks for.
 */
export abstract class PublicRepository extends Repository {
  constructor() {
    super(createPublicClient());
  }
}
