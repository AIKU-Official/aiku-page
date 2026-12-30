import { type NamedPerson } from "@/lib/members/types";
import type { NewsKind } from "@/lib/news/kinds";

/** Where a paper is found besides its own page. */
export type PaperLink = "arxiv" | "huggingface" | "github" | "project";
export type PaperLinkUrls = Record<PaperLink, string | null>;

export type NewsItem = {
  id: string;
  /** The date as far as it is known (YYYY-MM-DD, YYYY-MM or YYYY), or null. */
  date: string | null;
  kind: NewsKind;
  title: string;
  /** The conference or journal of a paper, the host of an award; "" when not given. */
  venue: string;
  /** The conference alone ("CVPR" of "CVPR 2026 Highlight"); null for journals and all but papers. */
  venueName: string | null;
  summary: string;
  linkUrl: string | null;
  linkLabel: string;
  /** A paper's other links; all null for the other kinds. */
  links: PaperLinkUrls;
  /** The members who wrote or won it. */
  people: NamedPerson[];
  /** How many more were on it who are not shown, being off the roster; 0 when not known. */
  others: number;
};
