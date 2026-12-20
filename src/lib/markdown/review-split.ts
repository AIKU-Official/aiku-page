/**
 * Splits a review written for a whole session (on Notion each member wrote one
 * review per session) into one review per talk, by the headings its writer
 * put above each talk: the talk's title or presenter ("1. **GraphRAG**",
 * "김OO님 발표"), or only its number in the session ("1.", "2."), as nearly
 * everyone wrote them. Used by scripts/import-reviews.py through
 * scripts/split-reviews.ts, so the import stays the one way reviews arrive.
 *
 * The split is refused (null) rather than guessed: when a talk has no heading,
 * when the headings are out of order or match another talk, or when text
 * stands before the first heading.
 */
import type { JSONContent } from "@tiptap/core";

import { fromMarkdown, toMarkdown } from "./rich-text";

export type SplitTalk = {
  title: string;
  /** Presenters' names. */
  speakers: string[];
  /** Whether the writer presents this talk (writers do not review their own). */
  own?: boolean;
};

export type SplitPart = { talk: number; markdown: string };

/** A block of the review's top level, or one item of a top-level list. */
type Unit = {
  nodes: JSONContent[];
  /** The text that could head a talk: a short paragraph or heading, or a list item's first line. */
  heading?: string;
  /** The number in front of it, from an ordered list or written out ("1."). */
  ordinal?: number;
  /** For a list item: its list and its place there. */
  list?: { id: number; index: number };
  /** What follows the heading inside the same block (a list item's nested content). */
  rest?: JSONContent[];
  /** A list item's first block, the line that may head a talk. */
  first?: JSONContent;
};

const HEADING_MAX = 100;
const textOf = (node: JSONContent): string =>
  node.type === "hardBreak" ? " " : (node.text ?? (node.content ?? []).map(textOf).join(""));
const squash = (text: string) =>
  text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");

function units(doc: JSONContent): Unit[] {
  const out: Unit[] = [];
  let lists = 0;
  for (const node of doc.content ?? []) {
    if (node.type === "orderedList" || node.type === "bulletList") {
      const id = lists++;
      const start = node.type === "orderedList" ? Number(node.attrs?.start ?? 1) : undefined;
      (node.content ?? []).forEach((item, index) => {
        const [first, ...rest] = item.content ?? [];
        const attrs = start === undefined ? node.attrs : { ...node.attrs, start: start + index };
        const own = { ...node, attrs, content: [item] };
        const text = first?.type === "paragraph" ? textOf(first).trim() : "";
        out.push({
          nodes: [own],
          heading: text && text.length <= HEADING_MAX ? text : undefined,
          ordinal: start === undefined ? undefined : start + index,
          list: { id, index },
          rest,
          first,
        });
      });
      continue;
    }
    const text = textOf(node).trim();
    const short =
      (node.type === "paragraph" || node.type === "heading") && text.length <= HEADING_MAX;
    const numbered = short ? /^(\d)\s*[.)]?\s*(.*)$/.exec(text) : null;
    out.push({
      nodes: [node],
      heading: short && text ? text : undefined,
      ordinal:
        numbered && (numbered[2] === "" || /^\D/.test(numbered[2]))
          ? Number(numbered[1])
          : undefined,
    });
  }
  return out;
}

/** Whether a heading names this talk: its title, or one of its presenters. */
function names(heading: string, talk: SplitTalk): boolean {
  const text = squash(heading.replace(/^\d\s*[.)]\s*/, ""));
  const title = squash(talk.title);
  if (text.length >= 4 && title.length >= 4) {
    if (text.includes(title) || title.includes(text)) return true;
    if (dice(text, title) >= 0.6) return true;
  }
  return (
    heading.length <= 40 && talk.speakers.some((name) => name.length >= 2 && heading.includes(name))
  );
}

/** Whether a heading is no more than the talk's name: its title or presenter, with a word or two ("님 발표", "후기"). */
function onlyNames(heading: string, talk: SplitTalk): boolean {
  if (!names(heading, talk)) return false;
  const text = squash(heading.replace(/^\d\s*[.)]?\s*/, ""));
  const longest = Math.max(
    squash(talk.title).length,
    ...talk.speakers.map((name) => squash(name).length),
  );
  return text.length <= longest + 6;
}

function dice(a: string, b: string): number {
  const pairs = (s: string) => {
    const m = new Map<string, number>();
    for (let i = 0; i < s.length - 1; i++)
      m.set(s.slice(i, i + 2), (m.get(s.slice(i, i + 2)) ?? 0) + 1);
    return m;
  };
  const x = pairs(a);
  const y = pairs(b);
  let both = 0;
  for (const [k, n] of x) both += Math.min(n, y.get(k) ?? 0);
  const total = Math.max(a.length - 1, 0) + Math.max(b.length - 1, 0);
  return total ? (2 * both) / total : 0;
}

/**
 * Headings found by name: the first unit naming each talk, when it names only
 * that one. Null when a numbered heading names a talk its number does not
 * stand for in this session.
 */
function byName(all: Unit[], talks: SplitTalk[], numbering: Numbering): Map<number, number> | null {
  const picks = new Map<number, number>();
  for (const [at, unit] of all.entries()) {
    if (!unit.heading) continue;
    const named = talks.flatMap((talk, i) => (names(unit.heading!, talk) ? [i] : []));
    if (named.length !== 1 || picks.has(named[0])) continue;
    const meant = unit.ordinal === undefined ? undefined : numbering.get(unit.ordinal);
    if (meant !== undefined && meant !== named[0]) return null;
    picks.set(named[0], at);
  }
  return picks;
}

/**
 * Headings found by number, in order, by what each number stands for in this
 * session (numberingFrom). A list item past its list's first counts only when
 * the items before it were headings too, so a numbered list inside one talk's
 * part is not read as headings.
 */
function byNumber(all: Unit[], talks: SplitTalk[], numbering: Numbering): Map<number, number> {
  const picks = new Map<number, number>();
  const picked = new Set<number>();
  const ordinals = [...numbering.keys()].sort((a, b) => a - b);
  let next = 0;
  all.forEach((unit, at) => {
    if (next >= ordinals.length || unit.ordinal !== ordinals[next]) return;
    if (unit.list && unit.list.index > 0 && !picked.has(at - 1)) return;
    if (unit.list && unit.list.index > 0 && all[at - 1].list?.id !== unit.list.id) return;
    const talk = numbering.get(unit.ordinal)!;
    if (talks.some((other, i) => i !== talk && names(unit.heading ?? "", other))) return;
    picks.set(talk, at);
    picked.add(at);
    next++;
  });
  // A list whose items head the talks must not go on past them: then it is a list of points.
  for (const at of picked) {
    const after = all[at + 1];
    if (after?.list && after.list.id === all[at].list?.id && !picked.has(at + 1)) picks.clear();
  }
  return picks;
}

/** What each heading number stands for in one session: number → talk index. */
export type Numbering = Map<number, number>;

/** The (number, talk) pairs a review shows: numbered headings that name a talk. */
export function headingVotes(markdown: string, talks: SplitTalk[]): [number, number][] {
  return units(fromMarkdown(markdown)).flatMap((unit) => {
    if (unit.ordinal === undefined || !unit.heading) return [];
    const named = talks.flatMap((talk, i) => (names(unit.heading!, talk) ? [i] : []));
    return named.length === 1 ? [[unit.ordinal, named[0]] as [number, number]] : [];
  });
}

/**
 * The session's numbering, from the votes of all its reviews: a number stands
 * for a talk when at least two headings and four in five of those with that
 * number say so. Writers number the talks in the order they were given, which
 * is not always the order the site lists them in.
 */
export function numberingFrom(votes: [number, number][]): Numbering {
  const tally = new Map<number, Map<number, number>>();
  for (const [ordinal, talk] of votes) {
    const row = tally.get(ordinal) ?? new Map<number, number>();
    row.set(talk, (row.get(talk) ?? 0) + 1);
    tally.set(ordinal, row);
  }
  const out: Numbering = new Map();
  for (const [ordinal, row] of tally) {
    const total = [...row.values()].reduce((a, b) => a + b, 0);
    const [talk, n] = [...row.entries()].sort((a, b) => b[1] - a[1])[0];
    if (n >= 2 && n / total >= 0.8) out.set(ordinal, talk);
  }
  const talks = [...out.values()];
  for (const [ordinal, talk] of out)
    if (talks.indexOf(talk) !== talks.lastIndexOf(talk)) out.delete(ordinal);
  return out;
}

/** The units' blocks, with the items of one list back in one list. */
function joinLists(run: Unit[]): JSONContent[] {
  const out: JSONContent[] = [];
  run.forEach((unit, i) => {
    const prev = run[i - 1];
    if (unit.list && prev?.list?.id === unit.list.id) {
      const list = out[out.length - 1];
      list.content = [...(list.content ?? []), ...(unit.nodes[0].content ?? [])];
    } else {
      out.push(...unit.nodes.map((node) => ({ ...node })));
    }
  });
  return out;
}

const blank = (node: JSONContent) =>
  node.type === "paragraph" &&
  !textOf(node)
    .replace(/\u00a0/g, "")
    .trim();

/** One review per talk, in talk order, or null when the review cannot be split for sure. */
export function splitReview(
  markdown: string,
  talks: SplitTalk[],
  numbering: Numbering = new Map(),
): SplitPart[] | null {
  const reviewed = talks.flatMap((talk, i) => (talk.own ? [] : [i]));
  // A session of one talk: the whole review is that talk's.
  if (talks.length === 1 && reviewed.length === 1) return [{ talk: 0, markdown }];
  if (reviewed.length === 0) return null;
  const all = units(fromMarkdown(markdown));

  // Headings may also name the writer's own talk; every other talk needs one.
  const covers = (p: Map<number, number> | null) => !!p && reviewed.every((i) => p.has(i));
  let picks = byName(all, talks, numbering);
  if (!covers(picks)) {
    // A writer who presents a talk may have numbered only the others: numbers then say nothing for sure.
    if (reviewed.length !== talks.length) return null;
    picks = byNumber(all, talks, numbering);
    if (!covers(picks)) return null;
  }
  if (reviewed.length < 2 && picks!.size < 2) return null;

  const order = [...picks!.entries()].sort((a, b) => a[1] - b[1]);
  const first = order[0][1];
  if (all.slice(0, first).some((unit) => unit.nodes.some((node) => !blank(node)))) return null;

  const parts: SplitPart[] = [];
  for (const [i, [talk, at]] of order.entries()) {
    const end = i + 1 < order.length ? order[i + 1][1] : all.length;
    const head = all[at];
    // A heading that only names the talk (or only numbers it) is dropped; one
    // that says something ("1. 좋은 발표였다") is the start of the review.
    const said =
      head.heading === undefined ? null : squash(head.heading.replace(/^\d\s*[.)]?\s*/, ""));
    const bare = said === "" || (said !== null && onlyNames(head.heading!, talks[talk]));
    const lead = bare ? [] : head.list ? [head.first!] : head.nodes;
    const content = [...lead, ...(head.rest ?? []), ...joinLists(all.slice(at + 1, end))];
    while (content.length && blank(content[0])) content.shift();
    while (content.length && blank(content[content.length - 1])) content.pop();
    const text = content.length ? toMarkdown({ type: "doc", content }).trim() : "";
    if (talks[talk].own) {
      // A note on one's own talk ("내 발표") is let go; anything longer is kept whole.
      if (text.length > 30) return null;
      continue;
    }
    // A talk only listed, with nothing under it, was not reviewed. Text that is
    // missing anywhere else may have gone to another part: refuse rather than guess.
    if (!text) {
      if (end === at + 1 && !head.rest?.length) continue;
      return null;
    }
    parts.push({ talk, markdown: text });
  }
  return parts.length ? parts.sort((a, b) => a.talk - b.talk) : null;
}
