import { describe, expect, it } from "vitest";

import {
  ACCESS_LEVELS,
  GIVEN_ACCESS,
  isAccessLevel,
  isAdminLevel,
  isInsider,
  isTermLevel,
  mayRecruit,
} from "./rights";

describe("the five rights", () => {
  it("each open what every one before them opens", () => {
    expect(ACCESS_LEVELS.filter(isInsider)).toEqual(["general", "tech", "presidency", "root"]);
    expect(ACCESS_LEVELS.filter(mayRecruit)).toEqual(["tech", "presidency", "root"]);
    expect(ACCESS_LEVELS.filter(isAdminLevel)).toEqual(["presidency", "root"]);
    expect(ACCESS_LEVELS.filter(isTermLevel)).toEqual(["tech", "presidency"]);
    expect(GIVEN_ACCESS).toEqual(["external", "general", "tech", "presidency"]);
  });

  it("open nothing to a visitor, nor to a name that is not one of them", () => {
    for (const opens of [isInsider, mayRecruit, isAdminLevel]) {
      expect([opens(null), opens(undefined)]).toEqual([false, false]);
    }
    expect(["member", "junior", "recruiting", "", null].some(isAccessLevel)).toBe(false);
  });
});
