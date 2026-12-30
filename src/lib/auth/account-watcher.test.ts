import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { AccountWatcher } from "./account-watcher";
import type { AccountStanding } from "./member-account";

type Session = { access_token: string; user: object } | null;
let announce: ((event: string, session: Session) => void) | undefined;
const session = { access_token: "t", user: { id: "u1", user_metadata: {}, app_metadata: {} } };
const syncAdminSession = vi.hoisted(() => vi.fn());

vi.mock("@/lib/supabase/auth-client", () => ({
  getAuthClient: () => ({
    auth: {
      onAuthStateChange: (listener: typeof announce) => (announce = listener),
      getSession: async () => ({ data: { session } }),
    },
  }),
}));
vi.mock("@/actions/auth", () => ({ syncAdminSession, clearSessions: vi.fn() }));

const member = { id: "m1", name: "홍길동" } as NonNullable<AccountStanding["member"]>;
const readStanding = vi.fn<() => Promise<AccountStanding>>();

/** Lets some time pass, with what is downloaded on demand along the way. */
async function pass(ms: number) {
  await vi.advanceTimersByTimeAsync(ms);
  await vi.dynamicImportSettled();
  await vi.advanceTimersByTimeAsync(0);
}

/** Supabase says someone is signed in: at a sign-in, and each time the tab is looked at again. */
async function signIn() {
  announce?.("SIGNED_IN", session);
  await pass(0);
}

/** A watcher whose tab has just signed in. */
async function signedIn() {
  const watcher = new AccountWatcher(readStanding);
  watcher.start();
  await pass(0);
  await signIn();
  return watcher;
}

beforeEach(() => {
  vi.useFakeTimers();
  announce = undefined;
  readStanding.mockReset().mockResolvedValue({ member, pending: false });
  syncAdminSession.mockReset().mockResolvedValue({ admin: true, root: false, recruiting: true });
});
afterEach(() => vi.useRealTimers());

it("tells whose the account is, and then what they may open", async () => {
  const watcher = await signedIn();
  expect(watcher.current()).toMatchObject({ member, admin: true, recruiting: true });
});

it("keeps the member when they cannot be read again, and asks once more", async () => {
  const watcher = await signedIn();
  readStanding.mockRejectedValueOnce(new Error("offline"));
  await signIn();
  expect(watcher.current()).toMatchObject({ member, admin: true });
  syncAdminSession.mockResolvedValue({ admin: false, root: false, recruiting: false });
  await pass(1000);
  expect(watcher.current()).toMatchObject({ member, admin: false });
});

it("says nothing of a first reading that fails until one succeeds", async () => {
  readStanding.mockRejectedValue(new Error("offline"));
  const watcher = await signedIn();
  expect(watcher.current()).toBeUndefined();
  readStanding.mockResolvedValue({ member: null, pending: true });
  await pass(5000);
  expect(watcher.current()).toMatchObject({ member: null, pending: true });
});

it("lets rights that cannot be read stand", async () => {
  const watcher = await signedIn();
  syncAdminSession.mockRejectedValueOnce(new Error("offline"));
  await watcher.refresh();
  expect(watcher.current()).toMatchObject({ member, admin: true });
});
