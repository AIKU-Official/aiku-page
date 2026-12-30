import { AuthApiError, AuthRetryableFetchError } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";

import type { Db } from "@/lib/supabase/repository";

import { AccountRepository } from "./accounts";

vi.mock("server-only", () => ({}));

const answering = (answer: { user: object | null; error: Error | null }) =>
  new AccountRepository({
    auth: { getUser: async () => ({ data: { user: answer.user }, error: answer.error }) },
  } as unknown as Db);

describe("ofToken", () => {
  it("answers the account of a good token, and none for a token that is refused", async () => {
    const good = answering({ user: { id: "u1", email: "hong@example.com" }, error: null });
    expect(await good.ofToken("t")).toEqual({ id: "u1", email: "hong@example.com" });
    const expired = answering({ user: null, error: new AuthApiError("expired", 403, "bad_jwt") });
    expect(await expired.ofToken("t")).toBeNull();
  });

  it("signs nobody out while the server cannot tell", async () => {
    for (const error of [
      new AuthRetryableFetchError("unreachable", 0),
      new AuthRetryableFetchError("unavailable", 503),
      new AuthApiError("too many", 429, "over_request_rate_limit"),
    ]) {
      await expect(answering({ user: null, error }).ofToken("t")).rejects.toBe(error);
    }
  });
});
