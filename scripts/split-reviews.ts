/**
 * Splits session reviews into one per talk, for scripts/import-reviews.py
 * (src/lib/markdown/review-split.ts).
 *
 * Reads a JSON array of {session, markdown, talks: [{title, speakers, own}]} on
 * stdin and prints, in the same order, a JSON array of [{talk, markdown}] or
 * null. Reviews of one session share its numbering, learnt from all of them.
 */
import { readFileSync } from "node:fs";

import {
  headingVotes,
  numberingFrom,
  splitReview,
  type SplitTalk,
} from "../src/lib/markdown/review-split";

type Input = { session: string; markdown: string; talks: SplitTalk[] };
const reviews = JSON.parse(readFileSync(0, "utf8")) as Input[];
const votes = new Map<string, [number, number][]>();
for (const r of reviews)
  votes.set(r.session, [...(votes.get(r.session) ?? []), ...headingVotes(r.markdown, r.talks)]);
const numbering = new Map([...votes].map(([session, v]) => [session, numberingFrom(v)]));
process.stdout.write(
  JSON.stringify(reviews.map((r) => splitReview(r.markdown, r.talks, numbering.get(r.session)))),
);
