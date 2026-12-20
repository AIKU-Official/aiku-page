import { describe, expect, it } from "vitest";

import { headingVotes, numberingFrom, splitReview, type SplitTalk } from "./review-split";

const talks: SplitTalk[] = [
  { title: "그래프로 찾는 답", speakers: ["가나다"] },
  { title: "Diffusion 입문", speakers: ["라마바"] },
];
const identity = numberingFrom([
  [1, 0],
  [1, 0],
  [2, 1],
  [2, 1],
]);

describe("splitReview", () => {
  it("splits by numbered headings that name the talks, dropping the headings", () => {
    const parts = splitReview(
      "1. **그래프로 찾는 답**\n\n관계가 핵심이다.\n\n2. Diffusion 입문\n\n노이즈를 걷어 낸다.",
      talks,
    );
    expect(parts).toEqual([
      { talk: 0, markdown: "관계가 핵심이다." },
      { talk: 1, markdown: "노이즈를 걷어 낸다." },
    ]);
  });

  it("splits by presenter names", () => {
    const parts = splitReview("가나다님 발표\n\n좋았다.\n\n라마바님 발표\n\n어려웠다.", talks);
    expect(parts?.map((p) => p.markdown)).toEqual(["좋았다.", "어려웠다."]);
  });

  it("splits by numbers only as the session's writers numbered the talks", () => {
    const text = "1.\n\n첫 발표 이야기\n\n2.\n\n둘째 발표 이야기";
    expect(splitReview(text, talks, identity)?.map((p) => p.talk)).toEqual([0, 1]);
    const swapped = numberingFrom([
      [1, 1],
      [1, 1],
      [2, 0],
      [2, 0],
    ]);
    expect(splitReview(text, talks, swapped)).toEqual([
      { talk: 0, markdown: "둘째 발표 이야기" },
      { talk: 1, markdown: "첫 발표 이야기" },
    ]);
    expect(splitReview(text, talks)).toBeNull();
  });

  it("keeps a heading line that says something as the start of the review", () => {
    const parts = splitReview(
      "1. 그래프로 찾는 답이 정말 인상 깊었다\n2. 노이즈 이야기도 좋았다",
      talks,
      identity,
    );
    expect(parts?.map((p) => p.markdown)).toEqual([
      "그래프로 찾는 답이 정말 인상 깊었다",
      "노이즈 이야기도 좋았다",
    ]);
  });

  it("does not read a numbered list inside one part as headings", () => {
    const parts = splitReview(
      "1. 그래프로 찾는 답\n\n요점\n\n1. 하나\n2. 둘\n\n2. Diffusion 입문\n\n끝.",
      talks,
      identity,
    );
    expect(parts?.[0].markdown).toBe("요점\n\n1. 하나\n2. 둘");
    expect(parts?.[1].markdown).toBe("끝.");
  });

  it("refuses a list of points that runs past the talks", () => {
    expect(splitReview("1. 좋았다\n2. 재밌었다\n3. 길었다", talks, identity)).toBeNull();
  });

  it("refuses text before the first heading, and reviews without headings", () => {
    expect(
      splitReview("둘 다 좋았다.\n\n1. 그래프로 찾는 답\n\n가\n\n2. Diffusion 입문\n\n나", talks),
    ).toBeNull();
    expect(splitReview("두 발표 모두 좋았습니다.", talks, identity)).toBeNull();
  });

  it("leaves out a talk that was only listed, and the writer's own talk", () => {
    expect(splitReview("1. 그래프로 찾는 답\n2. Diffusion 입문\n\n좋았다.", talks)).toEqual([
      { talk: 1, markdown: "좋았다." },
    ]);
    const own = [{ ...talks[0], own: true }, talks[1]];
    expect(
      splitReview("1. 그래프로 찾는 답\n\n내 발표\n\n2. Diffusion 입문\n\n좋았다.", own),
    ).toEqual([{ talk: 1, markdown: "좋았다." }]);
  });

  it("gives a session of one talk the whole review", () => {
    expect(splitReview("좋았다.", [talks[0]])).toEqual([{ talk: 0, markdown: "좋았다." }]);
  });
});

describe("numberingFrom", () => {
  it("needs two votes and four in five to agree", () => {
    expect(numberingFrom(headingVotes("1. 그래프로 찾는 답\n\n2. Diffusion 입문", talks))).toEqual(
      new Map(),
    );
    expect(
      numberingFrom([
        [1, 0],
        [1, 0],
        [1, 1],
        [2, 1],
        [2, 1],
      ]),
    ).toEqual(new Map([[2, 1]]));
  });
});
