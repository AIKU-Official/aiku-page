import { describe, expect, it } from "vitest";

import { loginHref, safeReturnPath } from "./return-to";

describe("safeReturnPath", () => {
  it("takes a path on this site", () => {
    expect(safeReturnPath("/cli?code=BCDF-GHJK")).toBe("/cli?code=BCDF-GHJK");
    expect(safeReturnPath("/oauth/authorize?client_id=x&state=y")).toBe(
      "/oauth/authorize?client_id=x&state=y",
    );
  });

  it("refuses anything that leaves the site", () => {
    for (const value of [
      "https://evil.example",
      "//evil.example",
      "/\\evil.example",
      "cli",
      "",
      null,
    ]) {
      expect(safeReturnPath(value)).toBeNull();
    }
  });

  it("is carried to the login page", () => {
    expect(loginHref("/cli?code=BCDF-GHJK")).toBe("/login?next=%2Fcli%3Fcode%3DBCDF-GHJK");
  });
});
