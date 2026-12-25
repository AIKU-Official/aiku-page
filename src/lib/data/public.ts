import "server-only";

import { PERSON_MEMBER_SELECT, POSITION_SELECT } from "@/lib/members/positions";
import type { NewsKind } from "@/lib/news/kinds";
import type { RecruitmentNotice } from "@/lib/recruitment/phase";
import { todayInKorea } from "@/lib/studio/timeline";
import { createPublicClient } from "@/lib/supabase/public-client";
import type { Aikuthon, Generation, NewsItem, Project, Season } from "@/lib/types";

import { mapAikuthon, mapMember, mapNews, mapProject, mapSeason } from "./mappers";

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
  const { data, error } = await query
    .order("published_on", { ascending: false, nullsFirst: false })
    .order("sort_order")
    .order("created_at", { ascending: false });

  if (error) fail("소식", error.message);
  return (data ?? []).map(mapNews);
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
    .select("generation_number, announced_from, opens_on, closes_on, announced_until, apply_url")
    .gte("announced_until", todayInKorea(checkedAt))
    .order("announced_from")
    .limit(1)
    .maybeSingle();
  if (error) fail("모집 일정", error.message);
  return {
    round: data
      ? {
          generation: data.generation_number,
          announcedFrom: data.announced_from,
          opensOn: data.opens_on,
          closesOn: data.closes_on,
          announcedUntil: data.announced_until,
          applyUrl: data.apply_url,
        }
      : null,
    checkedAt,
  };
}

export type ProjectArchive = {
  seasons: Season[];
  /** Ordered by season, then by the admin-defined order within each season. */
  projects: Project[];
};

const PROJECT_SELECT =
  `*, seasons(name), project_tags(sort_order, tags(name)), project_members(name, role, sort_order, ${PERSON_MEMBER_SELECT})` as const;

/** One project with its season name, or null when there is none with this id. */
export async function getProject(id: string): Promise<Project | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data, error } = await createPublicClient()
    .from("projects")
    .select(PROJECT_SELECT)
    .eq("id", id)
    .maybeSingle();
  if (error) fail("프로젝트", error.message);
  return data ? mapProject(data, data.seasons?.name ?? "") : null;
}

export async function getProjectArchive(): Promise<ProjectArchive> {
  const supabase = createPublicClient();
  const [seasonResult, projectResult] = await Promise.all([
    supabase.from("seasons").select("id, name").order("sort_order").order("created_at"),
    supabase
      .from("projects")
      .select(PROJECT_SELECT)
      .order("sort_order")
      .order("created_at", { ascending: false }),
  ]);

  if (seasonResult.error) fail("시즌", seasonResult.error.message);
  if (projectResult.error) fail("프로젝트", projectResult.error.message);

  const seasons = (seasonResult.data ?? []).map(mapSeason);
  const seasonRank = new Map(seasons.map((season, index) => [season.id, index]));
  const seasonName = new Map(seasons.map((season) => [season.id, season.name]));

  const projects = (projectResult.data ?? [])
    .map((row) => mapProject(row, seasonName.get(row.season_id) ?? ""))
    // By season; within one, prize winners first in rank order, then the admin order.
    .sort(
      (a, b) =>
        (seasonRank.get(a.seasonId) ?? 0) - (seasonRank.get(b.seasonId) ?? 0) ||
        (a.awardRank ?? 9) - (b.awardRank ?? 9),
    );

  return { seasons, projects };
}

export async function getGenerations(): Promise<Generation[]> {
  const { data, error } = await createPublicClient()
    .from("generations")
    .select(`id, name, members(*, member_profiles(is_public, avatar_path), ${POSITION_SELECT})`)
    .order("sort_order")
    .order("created_at")
    .order("sort_order", { referencedTable: "members" })
    .order("created_at", { referencedTable: "members" });

  if (error) fail("멤버", error.message);
  return (data ?? []).map((row) => ({
    id: row.id,
    name: row.name,
    members: row.members.map(mapMember),
  }));
}

/** Every AIKUTHON with its awards and organizers, newest first. */
export async function getAikuthons(): Promise<Aikuthon[]> {
  const { data, error } = await createPublicClient()
    .from("aikuthons")
    .select(
      `*, aikuthon_tags(sort_order, tags(name)), aikuthon_partners(name, role, sort_order), aikuthon_tracks(name, sort_order), aikuthon_awards(rank, prize, team_name, sort_order, aikuthon_award_members(name, sort_order, ${PERSON_MEMBER_SELECT})), aikuthon_organizers(name, sort_order, ${PERSON_MEMBER_SELECT})`,
    )
    .order("starts_on", { ascending: false });
  if (error) fail("AIKUTHON", error.message);
  return (data ?? []).map(mapAikuthon);
}
