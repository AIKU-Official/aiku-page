import { describe, expect, it } from "vitest";

import { accessApart, type AccessHolder } from "./access";
import type { PositionTitle } from "./positions";

describe("accessApart", () => {
  const holder = (change: Partial<AccessHolder>): AccessHolder => ({
    id: "m1",
    name: "홍길동",
    generation: "8기",
    level: "general",
    term: null,
    next_level: null,
    positions: [],
    ...change,
  });

  it("is a right the position does not tell", () => {
    expect(
      accessApart(
        holder({
          level: "presidency",
          term: "8기",
          positions: [{ generation: "8기", title: "기획집행부장" }],
        }),
      ),
    ).toBe("presidency");
    expect(accessApart(holder({ level: "tech", term: "9기" }))).toBe("tech");
    expect(
      accessApart(holder({ level: "root", positions: [{ generation: "8기", title: "회장" }] })),
    ).toBe("root");
  });

  it("is nothing where the position tells it, or for a member's own right", () => {
    const as = (title: PositionTitle, generation: string) => ({
      term: "9기",
      positions: [{ generation, title }],
    });
    expect(accessApart(holder({ level: "presidency", ...as("부회장", "9기") }))).toBeNull();
    expect(accessApart(holder({ level: "tech", ...as("기술학술부장", "9기") }))).toBeNull();
    // A position of another generation does not explain it.
    expect(accessApart(holder({ level: "tech", ...as("기술학술부장", "8기") }))).toBe("tech");
    expect(accessApart(holder({}))).toBeNull();
    expect(accessApart(holder({ level: "external" }))).toBeNull();
  });
});
