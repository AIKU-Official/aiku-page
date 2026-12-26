import "server-only";

import { revalidatePath } from "next/cache";

// Public pages are built ahead and refreshed hourly (ISR). When content
// changes, these are the pages to rebuild at once. One table for every writer:
// admin Server Actions and the import scripts (through /api/revalidate).

export const CONTENT_KINDS = ["news", "projects", "members", "aikuthons", "recruitments"] as const;
export type ContentKind = (typeof CONTENT_KINDS)[number];

type Target = { path: string; type?: "page" };

const PROFILE: Target = { path: "/members/[id]", type: "page" };

const AFFECTED: Record<ContentKind, Target[]> = {
  // Papers are on /publications, the rest on /news, all of them on the home page
  // and on the profiles of the members concerned.
  news: [{ path: "/" }, { path: "/news" }, { path: "/publications" }, PROFILE],
  // Projects are for members and are read afresh on every visit; no public page
  // holds them.
  projects: [],
  members: [{ path: "/members" }, PROFILE],
  // Profiles list the AIKUTHONs a member placed at or ran.
  aikuthons: [{ path: "/aikuthon" }, PROFILE],
  // The open recruiting round is announced on the home page and on Contact.
  recruitments: [{ path: "/" }, { path: "/contact" }],
};

// The tables each kind of content is shown from, for writes that name the
// tables they changed (an ops command's `tables`). AIKUTHON tables all start
// with "aikuthon" (aikuthon_awards, aikuthon_tags …).
const TABLE_KINDS: Record<string, ContentKind> = {
  news: "news",
  news_members: "news",
  projects: "projects",
  project_members: "projects",
  project_tags: "projects",
  // A renamed field shows on AIKUTHON, the public page that lists fields.
  tags: "aikuthons",
  members: "members",
  generations: "members",
  member_positions: "members",
  member_profiles: "members",
  recruitments: "recruitments",
};

/** The kinds of content a change to these tables touches, in CONTENT_KINDS order. */
export function contentKindsOfTables(tables: readonly string[]): ContentKind[] {
  const kinds = new Set<ContentKind>();
  for (const table of tables) {
    const kind = Object.hasOwn(TABLE_KINDS, table)
      ? TABLE_KINDS[table]
      : table.startsWith("aikuthon")
        ? "aikuthons"
        : undefined;
    if (kind) kinds.add(kind);
  }
  return CONTENT_KINDS.filter((kind) => kinds.has(kind));
}

export const isContentKind = (value: unknown): value is ContentKind =>
  typeof value === "string" && (CONTENT_KINDS as readonly string[]).includes(value);

/** Marks the public pages that show these kinds of content for rebuilding. */
export function revalidateContent(kinds: readonly ContentKind[]): void {
  const seen = new Set<string>();
  for (const kind of kinds) {
    for (const { path, type } of AFFECTED[kind]) {
      const key = `${path} ${type ?? ""}`;
      if (seen.has(key)) continue;
      seen.add(key);
      revalidatePath(path, type);
    }
  }
}
