import "server-only";

import { unstable_cache } from "next/cache";

import { SITE_DEVELOPERS_TAG } from "@/lib/cache/content-paths";
import { PERSON_MEMBER_COLUMNS, PERSON_MEMBER_SELECT, POSITION_SELECT } from "@/lib/members/positions";
import { rootMemberIds } from "@/lib/members/root";
import type { NewsKind } from "@/lib/news/kinds";
import type { RecruitmentNotice } from "@/lib/recruitment/phase";
import { RECRUITMENT_SELECT, toRecruitment } from "@/lib/recruitment/row";
import { siteDevelopers } from "@/lib/site";
import { todayInKorea } from "@/lib/studio/timeline";
import { createPublicClient } from "@/lib/supabase/public-client";
import type { Aikuthon, Generation, NewsItem, ProjectPersonMember } from "@/lib/types";

import { mapAikuthon, mapMember, mapNews, mapPersonMember } from "./mappers";

// Loaders for the public pages. They throw on failure: at build time that
// fails the deploy, and during ISR revalidation Next.js keeps serving the last
// good page instead of an empty one.

const fail = (what: string, message: string): never => {
  throw new Error(`${what}을(를) 불러오지 못했습니다: ${message}`);
};

/**
 * News, newest first and the undated last (as `aiku news list`): of these kinds
 * (every kind when none are given), or those one member is on.
 */
export async function getNews({
  kinds,
  memberId,
}: { kinds?: readonly NewsKind[]; memberId?: string } = {}): Promise<NewsItem[]> {
  const db = createPublicClient();
  let query = db.from("news").select(`*, news_members(name, sort_order, ${PERSON_MEMBER_SELECT})`);
  if (kinds) query = query.in("kind", kinds);
  if (memberId) {
    const { data, error } = await db
      .from("news_members")
      .select("news_id")
      .eq("member_id", memberId);
    if (error) fail("소식", error.message);
    if (!data?.length) return [];
    query = query.in(
      "id",
      data.map((row) => row.news_id),
    );
  }
  const [{ data, error }, roots] = await Promise.all([
    query
      .order("published_on", { ascending: false, nullsFirst: false })
      .order("sort_order")
      .order("created_at", { ascending: false }),
    rootMemberIds(),
  ]);

  if (error) fail("소식", error.message);
  return (data ?? []).map((row) => mapNews(row, roots));
}

/**
 * The recruiting round to announce: the earliest one whose announcement is
 * not over yet by Korean date, or null. The page works out in the browser
 * where the round stands at this moment, so it changes on time between rebuilds.
 */
export async function getRecruitment(): Promise<RecruitmentNotice> {
  const checkedAt = Date.now();
  const { data, error } = await createPublicClient()
    .from("recruitments")
    .select(RECRUITMENT_SELECT)
    .gte("announced_until", todayInKorea(checkedAt))
    .order("announced_from")
    .limit(1)
    .maybeSingle();
  if (error) fail("모집 일정", error.message);
  return {
    round: data ? toRecruitment(data) : null,
    checkedAt,
  };
}

export async function getGenerations(): Promise<Generation[]> {
  const [{ data, error }, roots] = await Promise.all([
    createPublicClient()
      .from("generations")
      .select(`id, name, members(*, member_profiles(is_public, avatar_path), ${POSITION_SELECT})`)
      .order("sort_order")
      .order("created_at")
      .order("sort_order", { referencedTable: "members" })
      .order("created_at", { referencedTable: "members" }),
    rootMemberIds(),
  ]);

  if (error) fail("학회원 명단", error.message);
  return (data ?? []).map((row) => ({
    id: row.id,
    name: row.name,
    members: row.members.map((member) => mapMember(member, roots)),
  }));
}

/** Every AIKUTHON with its awards and organizers, newest first. */
export async function getAikuthons(): Promise<Aikuthon[]> {
  const [{ data, error }, roots] = await Promise.all([
    createPublicClient()
    .from("aikuthons")
    .select(
      `*, aikuthon_tags(sort_order, tags(name)), aikuthon_partners(name, role, sort_order), aikuthon_tracks(name, sort_order), aikuthon_awards(rank, prize, team_name, sort_order, aikuthon_award_members(name, sort_order, ${PERSON_MEMBER_SELECT})), aikuthon_organizers(name, sort_order, ${PERSON_MEMBER_SELECT})`,
    )
    .order("starts_on", { ascending: false }),
    rootMemberIds(),
  ]);
  if (error) fail("AIKUTHON", error.message);
  return (data ?? []).map((row) => mapAikuthon(row, roots));
}

/**
 * The members who built the site, by GitHub account, for their name cards at the foot
 * of every page. Read once an hour for all pages together, and again as soon as a
 * member changes (revalidateContent).
 */
export const getSiteDevelopers = unstable_cache(
  async (): Promise<Record<string, ProjectPersonMember | null>> => {
    const [{ data, error }, roots] = await Promise.all([
      createPublicClient()
        .from("members")
        .select(PERSON_MEMBER_COLUMNS)
        .in(
          "name",
          siteDevelopers.map(({ name }) => name),
        ),
      rootMemberIds(),
    ]);
    if (error) fail("개발자 정보", error.message);
    return Object.fromEntries(
      siteDevelopers.map(({ name, generation, github }) => [
        github,
        mapPersonMember(
          data?.find((row) => row.name === name && row.generations.name === generation) ?? null,
          roots,
        ),
      ]),
    );
  },
  ["site-developers"],
  { revalidate: 3600, tags: [SITE_DEVELOPERS_TAG] },
);
