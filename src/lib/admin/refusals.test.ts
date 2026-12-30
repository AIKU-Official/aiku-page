import { describe, expect, it } from "vitest";

import { refusalWords } from "./refusals";

describe("refusalWords", () => {
  it("words the database's own refusals", () => {
    expect(refusalWords({ message: "ADMIN_ALREADY_REVERTED" })).toBe("이미 되돌린 변경입니다.");
  });

  it("names the column that was left empty", () => {
    expect(
      refusalWords({
        message: 'null value in column "title" of relation "projects" violates not-null constraint',
      }),
    ).toBe("필수 칸이 비어 있습니다: title");
  });

  it("adds what the database says in detail", () => {
    expect(
      refusalWords({
        message: 'duplicate key value violates unique constraint "tags_name_key"',
        details: "Key (name)=(NLP) already exists.",
      }),
    ).toContain("Key (name)=(NLP) already exists.");
  });

  it("leaves any other error alone", () => {
    expect(refusalWords({ message: "connection reset", details: null })).toBeNull();
  });
});
