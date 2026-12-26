import { describe, expect, it } from "vitest";

import { needsPin, removalText } from "./roster-edits";

describe("needsPin", () => {
  it("pins only a grade the OB rule would take away", () => {
    expect(needsPin("senior", 7, 9)).toBe(true);
    expect(needsPin("senior", 8, 9)).toBe(false);
    expect(needsPin("ob", 7, 9)).toBe(false);
    expect(needsPin("active_ob", 6, 9)).toBe(false);
  });
});

describe("removalText", () => {
  it("says what goes and what keeps only the name", () => {
    const text = removalText({
      members: [
        {
          deleted: { attendance: 19, point_entries: 0 },
          kept_as_name: { talks: 5, projects: 1 },
        },
      ],
    });
    expect(text).toBe(
      "계정, 학번, 프로필, 직책, 출결 19건이 함께 삭제됩니다. 프로젝트, 발표, 소식, AIKUTHON 기록 6건에는 이름만 남습니다.",
    );
  });
});
