import { SignJWT } from "jose";
import { afterEach, describe, expect, it, vi } from "vitest";

import { signFilePass, signSessionToken, verifyFilePass, verifySessionToken } from "./token";

const secret = "x".repeat(48);

describe("session token", () => {
  it("round-trips the admin's member id", async () => {
    const token = await signSessionToken("member-1", secret);
    expect(await verifySessionToken(token, secret)).toBe("member-1");
  });

  it("rejects a different secret and garbage", async () => {
    const token = await signSessionToken("member-1", secret);
    expect(await verifySessionToken(token, "y".repeat(48))).toBeNull();
    expect(await verifySessionToken(`${token}x`, secret)).toBeNull();
    expect(await verifySessionToken(undefined, secret)).toBeNull();
    expect(await verifySessionToken(token, undefined)).toBeNull();
  });

  it("rejects expired tokens and tokens for another audience", async () => {
    const key = new TextEncoder().encode(secret);
    const expired = await new SignJWT({})
      .setProtectedHeader({ alg: "HS256" })
      .setSubject("admin")
      .setIssuer("aiku")
      .setAudience("aiku-admin")
      .setExpirationTime(Math.floor(Date.now() / 1000) - 10)
      .sign(key);
    const otherAudience = await new SignJWT({})
      .setProtectedHeader({ alg: "HS256" })
      .setSubject("admin")
      .setIssuer("aiku")
      .setAudience("elsewhere")
      .setExpirationTime("1h")
      .sign(key);

    expect(await verifySessionToken(expired, secret)).toBeNull();
    expect(await verifySessionToken(otherAudience, secret)).toBeNull();
  });
});

describe("file pass", () => {
  afterEach(() => void vi.useRealTimers());

  it("names the member, and is not an admin session nor the other way round", async () => {
    const pass = await signFilePass("member-1", secret);
    expect(await verifyFilePass(pass, secret)).toEqual({ memberId: "member-1", stale: false });
    expect(await verifySessionToken(pass, secret)).toBeNull();
    expect(await verifyFilePass(await signSessionToken("member-1", secret), secret)).toBeNull();
  });

  it("is due for renewal after a day and ends after a week", async () => {
    vi.useFakeTimers({ now: new Date("2027-03-01T00:00:00Z") });
    const pass = await signFilePass("member-1", secret);
    vi.setSystemTime(new Date("2027-03-02T01:00:00Z"));
    expect(await verifyFilePass(pass, secret)).toEqual({ memberId: "member-1", stale: true });
    vi.setSystemTime(new Date("2027-03-08T01:00:00Z"));
    expect(await verifyFilePass(pass, secret)).toBeNull();
  });
});
