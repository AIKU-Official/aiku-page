import { describe, expect, it } from "vitest";

import {
  ACCESS_LEVELS,
  accessApart,
  type AccessHolder,
  isAccessLevel,
  isAdminLevel,
  isInsider,
  isTermLevel,
  mayRecruit,
} from "./rights";

describe("the six rights", () => {
  it("each open what every one before them opens", () => {
    expect(ACCESS_LEVELS.filter(isInsider)).toEqual([
      "general",
      "recruiting",
      "tech",
      "presidency",
      "root",
    ]);
    expect(ACCESS_LEVELS.filter(mayRecruit)).toEqual(["recruiting", "tech", "presidency", "root"]);
    expect(ACCESS_LEVELS.filter(isAdminLevel)).toEqual(["presidency", "root"]);
    expect(ACCESS_LEVELS.filter(isTermLevel)).toEqual(["recruiting", "tech", "presidency"]);
  });

  it("open nothing to a visitor, nor to a name that is not one of them", () => {
    for (const opens of [isInsider, mayRecruit, isAdminLevel]) {
      expect([opens(null), opens(undefined)]).toEqual([false, false]);
    }
    expect(["member", "junior", "", null].some(isAccessLevel)).toBe(false);
  });
});

describe("accessApart", () => {
  const holder = (change: Partial<AccessHolder>): AccessHolder => ({
    id: "m1",
    name: "홍길동",
    generation: "8기",
    level: "general",
    next_level: null,
    titles: [],
    ...change,
  });

  it("is a right the position does not tell", () => {
    expect(accessApart(holder({ level: "presidency", titles: ["기획집행부장"] }))).toBe(
      "presidency",
    );
    expect(accessApart(holder({ level: "recruiting" }))).toBe("recruiting");
    expect(accessApart(holder({ level: "root", titles: ["회장"] }))).toBe("root");
  });

  it("is nothing where the position tells it, or for a member's own right", () => {
    expect(accessApart(holder({ level: "presidency", titles: ["부회장"] }))).toBeNull();
    expect(accessApart(holder({ level: "tech", titles: ["기술학술부장"] }))).toBeNull();
    expect(accessApart(holder({}))).toBeNull();
    expect(accessApart(holder({ level: "external" }))).toBeNull();
  });

  it("does not tell who was named for the next generation", () => {
    expect(accessApart(holder({ level: "recruiting", next_level: "presidency" }))).toBeNull();
  });
});
