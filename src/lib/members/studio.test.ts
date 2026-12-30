import { describe, expect, it } from "vitest";

import { isOb } from "./studio";

describe("isOb", () => {
  it("covers both kinds of OB", () => {
    expect(["ob", "active_ob", "junior"].map(isOb)).toEqual([true, true, false]);
  });
});
