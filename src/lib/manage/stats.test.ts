import { describe, expect, it } from "vitest";

import { countBuckets, percent, pointBuckets, rateTicks, type StatsMember } from "./stats";

const member = (name: string, rest: Partial<StatsMember> = {}): StatsMember => ({
  id: name,
  name,
  generation: 8,
  points: 0,
  absences: 0,
  talks: 0,
  ...rest,
});
const names = (buckets: ReturnType<typeof countBuckets>) =>
  Object.fromEntries(
    buckets.flatMap(({ label, members }) =>
      members.length ? [[label, members.map(({ name }) => name).join()]] : [],
    ),
  );

describe("percent", () => {
  it("is whole, and nothing when nobody was asked for", () => {
    expect(percent({ generation: 8, attended: 31, marked: 38 })).toBe(82);
    expect(percent({ generation: 8, attended: 0, marked: 0 })).toBeNull();
    expect(percent(undefined)).toBeNull();
  });
});

describe("rateTicks", () => {
  it("starts under the lowest rate and ends at 100", () => {
    expect(rateTicks([98, 85, null])).toEqual([80, 85, 90, 95, 100]);
    expect(rateTicks([74])).toEqual([60, 80, 100]);
    expect(rateTicks([])).toEqual([80, 85, 90, 95, 100]);
  });
});

describe("countBuckets", () => {
  it("keeps the empty columns and gathers the rest in the last", () => {
    const buckets = countBuckets(
      [
        member("a"),
        member("b", { talks: 2 }),
        member("c", { talks: 8 }),
        member("d", { talks: 5 }),
      ],
      ({ talks }) => talks,
    );
    expect(buckets.map(({ label }) => label)).toEqual(["0", "1", "2", "3", "4", "5+"]);
    expect(names(buckets)).toEqual({ "0": "a", "2": "b", "5+": "c,d" });
  });
});

describe("pointBuckets", () => {
  it("puts only those at the threshold in its column", () => {
    const buckets = pointBuckets(
      [
        member("a", { points: -7.5 }),
        member("b", { points: -5 }),
        member("c", { points: -4.5 }),
        member("d", { points: -0.5 }),
        member("e", { points: 9 }),
        member("f", { points: null }),
      ],
      -5,
    );
    expect(buckets).toHaveLength(11);
    expect(names(buckets)).toEqual({ "-5": "a,b", "-4": "c", "0": "d", "+5": "e" });
  });
});
