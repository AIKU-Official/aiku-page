import { describe, expect, it } from "vitest";

import { allRows } from "./all-rows";

const table = (count: number) => {
  const asked: [number, number][] = [];
  const read = async (from: number, to: number) => {
    asked.push([from, to]);
    const data = Array.from({ length: count }, (_, i) => i).slice(from, to + 1);
    return { data, error: null };
  };
  return { asked, read };
};

describe("allRows", () => {
  it("reads past the thousand rows one request answers", async () => {
    const { asked, read } = table(2345);
    expect(await allRows(read)).toHaveLength(2345);
    expect(asked).toEqual([
      [0, 999],
      [1000, 1999],
      [2000, 2999],
    ]);
  });

  it("asks once for a short table, and once more for an exact page", async () => {
    const short = table(3);
    expect(await allRows(short.read)).toEqual([0, 1, 2]);
    expect(short.asked).toHaveLength(1);
    expect(await allRows(table(1000).read)).toHaveLength(1000);
  });

  it("fails rather than answer with a part", async () => {
    await expect(
      allRows(async () => ({ data: null, error: { message: "refused" } })),
    ).rejects.toThrow("refused");
  });
});
