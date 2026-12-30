import { eventPeople, type EventPersonRow, type Roots } from "@/lib/members/mappers";
import { knownDate } from "@/lib/news/format-date";
import { isNewsKind } from "@/lib/news/kinds";
import type { Tables } from "@/lib/supabase/database.types";

import { type NewsItem } from "./types";

export const mapNews = (
  row: Tables<"news"> & { news_members: EventPersonRow[] },
  roots: Roots,
): NewsItem => {
  const people = eventPeople(row.news_members, roots);
  return {
    id: row.id,
    date: knownDate(row.published_on, row.published_precision),
    kind: isNewsKind(row.kind) ? row.kind : "notice",
    title: row.title,
    venue: row.venue,
    venueName: row.venue_name,
    summary: row.summary,
    linkUrl: row.link_url,
    linkLabel: row.link_label,
    links: {
      arxiv: row.arxiv_url,
      huggingface: row.huggingface_url,
      github: row.github_url,
      project: row.project_url,
    },
    people,
    others: Math.max(0, (row.people_count ?? 0) - people.length),
  };
};
