import { describe, expect, it } from "vitest";

import { subjectParticle } from "./korean";

describe("subjectParticle", () => {
  it("reads Hangul from its final consonant", () => {
    expect(subjectParticle("노트북")).toBe("이");
    expect(subjectParticle("커서")).toBe("가");
  });

  it("reads Latin names as they are said", () => {
    expect(subjectParticle("AIKU CLI")).toBe("가");
    expect(subjectParticle("Claude")).toBe("가");
    expect(subjectParticle("Claude Code")).toBe("가");
    expect(subjectParticle("ChatGPT Desktop")).toBe("이");
    expect(subjectParticle("VS Code")).toBe("가");
    expect(subjectParticle("HTML")).toBe("이");
  });

  it("reads digits by their Korean names", () => {
    expect(subjectParticle("앱 3")).toBe("이");
    expect(subjectParticle("앱 2")).toBe("가");
  });
});
