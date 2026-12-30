import type { User } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";

import { loginIdToEmail } from "./login-id";
import { accountOf, withStanding } from "./member-account";

const user = (email: string, meta: Record<string, unknown> = {}, provider = "google") =>
  ({ id: "u1", email, user_metadata: meta, app_metadata: { provider } }) as unknown as User;

const member = {
  id: "m1",
  name: "홍길동",
  generation: "7기",
  department: "컴퓨터학과",
  grade: "senior" as const,
  position: "",
  avatarPath: "members/m1/1-a-me.png",
  insider: true,
};

describe("accountOf", () => {
  it("never shows the address made for an AIKU ID", () => {
    const account = accountOf(user(loginIdToEmail("aiku.hong"), {}, "email"));
    expect(account).toMatchObject({ name: "aiku.hong", loginId: "aiku.hong", email: null });
  });

  it("does not use the picture of Google or GitHub", () => {
    const account = accountOf(
      user("hong@example.com", { name: "Hong", avatar_url: "https://example.com/a.png" }),
    );
    expect(account).toMatchObject({ name: "Hong", email: "hong@example.com", avatarUrl: null });
  });

  it("gives no rights before they are read", () => {
    const account = accountOf(user("hong@example.com"));
    expect([account.admin, account.root, account.recruiting, account.member]).toEqual([
      false,
      false,
      false,
      null,
    ]);
  });
});

describe("withStanding", () => {
  const signedIn = accountOf(user("hong@example.com", { name: "Hong" }));

  it("names a member as the roster does, with the picture they uploaded", () => {
    const account = withStanding(signedIn, { member, pending: false });
    expect(account.name).toBe("홍길동");
    expect(account.avatarUrl).toBe("/files/members/m1/1-a-me.png");
  });

  it("keeps the sign-in's name while no member is known", () => {
    const account = withStanding(signedIn, { member: null, pending: true });
    expect(account).toMatchObject({ name: "Hong", avatarUrl: null, pending: true });
  });
});
