import "server-only";

import { revalidatePath, revalidateTag } from "next/cache";

// Public pages are built ahead and refreshed hourly (ISR). When content
// changes, these are the pages to rebuild at once. One table for every writer:
// admin Server Actions and the import scripts (through /api/revalidate).

export const CONTENT_KINDS = ["news", "projects", "members", "aikuthons", "recruitments"] as const;
export type ContentKind = (typeof CONTENT_KINDS)[number];

const AFFECTED: Record<ContentKind, string[]> = {
  // Papers are on /publications, the rest on /news, all of them on the home page.
  // Profiles, which list them too, are read afresh on every visit.
  news: ["/", "/news", "/publications"],
  // Projects are for members and are read afresh on every visit; no public page
  // holds them.
  projects: [],
  // A member's name card (picture, grade, positions, whether the profile is open) is
  // on every page that names people, and the generations are chosen from when signing up.
  members: [
    "/members",
    "/",
    "/news",
    "/publications",
    "/aikuthon",
    "/aikuthon/[slug]",
    "/login/signup",
    "/login/register",
  ],
  // A coming AIKUTHON is announced on the home page, the Dashboard and its own page.
  aikuthons: ["/aikuthon", "/aikuthon/[slug]", "/", "/dashboard"],
  // The open recruiting round is announced on the home page and on Contact.
  recruitments: ["/", "/contact"],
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
  // Which generation is in office, whose 회장 and 부회장 are named on them.
  generation_handovers: "members",
  seasons: "members",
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

/** The name cards at the foot of every page (getSiteDevelopers). */
export const SITE_DEVELOPERS_TAG = "site-developers";

/** Marks the public pages that show these kinds of content for rebuilding. */
export function revalidateContent(kinds: readonly ContentKind[]): void {
  for (const path of new Set(kinds.flatMap((kind) => AFFECTED[kind]))) {
    // A route pattern ("/aikuthon/[slug]") refreshes every page it matches, and needs its type.
    if (path.includes("[")) revalidatePath(path, "page");
    else revalidatePath(path);
  }
  if (kinds.includes("members")) revalidateTag(SITE_DEVELOPERS_TAG, { expire: 0 });
}
