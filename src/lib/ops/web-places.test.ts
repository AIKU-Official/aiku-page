import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { catalog } from "@aiku/core";
import { describe, expect, it } from "vitest";

/**
 * Whatever the aiku command can change can be changed on the site too. An editor
 * names the operation it runs; the few that go another way are listed here with
 * where that is. A new operation without a place on the site fails this test.
 */
const ELSEWHERE: Record<string, string> = {
  // The 출석부 saves a whole sheet; marking some, or clearing it, is part of that.
  "attendance.set": "src/components/attendance/AttendanceSheet.tsx",
  "attendance.clear": "src/components/attendance/AttendanceSheet.tsx",
  "history.undo": "src/components/admin/ChangeHistory.tsx",
  "calendar.renew": "src/components/studio/CalendarSubscribe.tsx",
};

/** Prepared by command alone, by the owner's choice: the next generation is shown on no page. */
const COMMAND_ONLY = ["generations.handover"];

const sources = readdirSync("src", { recursive: true, encoding: "utf8" })
  .filter((path) => /\.tsx?$/.test(path) && !path.includes(".test."))
  .map((path) => join("src", path));
const code = sources.map((path) => readFileSync(path, "utf8")).join("\n");
const writes = catalog.filter((op) => op.risk !== "read").map((op) => op.name);

describe("every write of the catalog", () => {
  it.each(writes.filter((name) => !COMMAND_ONLY.includes(name)))(
    "%s has its place on the site",
    (name) => {
      if (ELSEWHERE[name]) expect(sources).toContain(ELSEWHERE[name]);
      else expect(code).toContain(`"${name}"`);
    },
  );

  it("lists no exception that is not needed", () => {
    for (const name of [...Object.keys(ELSEWHERE), ...COMMAND_ONLY]) {
      expect(writes).toContain(name);
      expect(code).not.toContain(`"${name}"`);
    }
  });
});
