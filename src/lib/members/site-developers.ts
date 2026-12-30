import "server-only";

import { unstable_cache } from "next/cache";

import { SITE_DEVELOPERS_TAG } from "@/lib/cache/content-paths";

import { PublicMemberRepository } from "./public-repository";
import type { PersonMember } from "./types";

/**
 * Who built this site, named with their GitHub accounts at the foot of every page.
 * The generation finds each on the roster, for their name card (getSiteDevelopers).
 */
export const siteDevelopers = [
  { name: "이찬", generation: "7기", github: "ChanLumerico" },
  { name: "장서현", generation: "6기", github: "rrrref" },
];

/**
 * The members who built the site, by GitHub account, for their name cards at the foot
 * of every page. Read once an hour for all pages together, and again as soon as a
 * member changes (revalidateContent).
 */
export const getSiteDevelopers = unstable_cache(
  async (): Promise<Record<string, PersonMember | null>> => {
    const cards = await new PublicMemberRepository().nameCards(siteDevelopers);
    return Object.fromEntries(siteDevelopers.map(({ github }, index) => [github, cards[index]]));
  },
  ["site-developers"],
  { revalidate: 3600, tags: [SITE_DEVELOPERS_TAG] },
);
