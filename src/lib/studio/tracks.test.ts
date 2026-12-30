import { describe, expect, it } from "vitest";

import { trackNamed } from "./tracks";

const tracks = [
  { id: "a", label: "CV", name: "Computer Vision" },
  { id: "b", label: "NLP", name: "Natural Language Processing" },
];

describe("trackNamed", () => {
  it("tells one track, all of them on purpose, and no choice apart", () => {
    expect(trackNamed(tracks, "nlp")).toBe("b");
    expect(trackNamed(tracks, "all")).toBeNull();
    expect(trackNamed(tracks, null)).toBeUndefined();
    // A track this run does not have.
    expect(trackNamed(tracks, "RL")).toBeUndefined();
  });
});
