"use server";

import { randomBytes } from "node:crypto";

import { revalidatePath } from "next/cache";

import { unwrap } from "@/lib/actions/admin-action";
import type { ActionResult } from "@/lib/actions/result";
import {
  emptyProfile,
  mapProfile,
  MAX_AVATAR_BYTES,
  type MemberProfile,
  type ProfileAikuthon,
  type ProfileLecture,
  type ProfileProject,
  type ProfileSubject,
} from "@/lib/members/profile";
import {
  createObjectKey,
  fileExtension,
  IMAGE_EXTENSIONS,
  isObjectKeyOf,
  type SignedUpload,
} from "@/lib/storage/keys";
import { formatPositions, POSITION_SELECT } from "@/lib/members/positions";
import { getAdminSession } from "@/lib/auth/session";
import { signedInMember } from "@/lib/members/signed-in";
import { removeObjects, signedUpload } from "@/lib/storage/server";
import { createAdminClient } from "@/lib/supabase/admin-client";
import type { Tables } from "@/lib/supabase/database.types";
import { getNews } from "@/lib/data/public";
import { aikuthonAnchor } from "@/lib/aikuthons/anchor";
import { PROGRAMS } from "@/lib/studio/programs";
import { MEMBER_GRADES, type MemberGrade, type NewsItem } from "@/lib/types";
import { avatarUploadSchema, idSchema, profileSchema } from "@/lib/validators";
import { type Rank, isRank, toRank } from "@/lib/ranks";

export type ProfilePage = {
  subject: ProfileSubject;
  profile: MemberProfile;
  /** Filled from the project records, newest season first. */
  projects: ProfileProject[];
  /** The papers and the awards the member is on in the news, newest first. */
  papers: NewsItem[];
  awards: NewsItem[];
  /** AIKUTHONs placed at or run, from the award and organizer records, newest first. */
  aikuthons: ProfileAikuthon[];
  /** Filled from the DeepIntoDeep lectures the member gave, newest first. */
  lectures: ProfileLecture[];
};

type Db = ReturnType<typeof createAdminClient>;

const FAILED: ActionResult<never> = {
  ok: false,
  message: "요청을 처리하지 못했습니다. 잠시 후 다시 시도하세요.",
};

async function loadPage(db: Db, memberId: string): Promise<ProfilePage | null> {
  const row = unwrap(
    await db
      .from("members")
      .select(
        `id, name, department, grade, generations(name), member_profiles(*), ${POSITION_SELECT}`,
      )
      .eq("id", memberId)
      .maybeSingle(),
  );
  if (!row) return null;

  const taken = unwrap(
    await db
      .from("project_members")
      .select("role, projects(id, title, one_line, award_rank, seasons(name, sort_order))")
      .eq("member_id", memberId),
  );
  const projects = (taken ?? [])
    .map((entry) => ({ entry, order: entry.projects.seasons.sort_order }))
    .sort((a, b) => a.order - b.order)
    .map(({ entry }): ProfileProject => {
      const rank = entry.projects.award_rank;
      return {
        id: entry.projects.id,
        title: entry.projects.title,
        season: entry.projects.seasons.name,
        role: entry.role === "leader" ? "leader" : "member",
        awardRank: toRank(rank),
        oneLine: entry.projects.one_line,
      };
    });

  const EVENT = "aikuthons(id, edition, name, task_title, starts_on)";
  const [won, ran] = await Promise.all([
    db
      .from("aikuthon_award_members")
      .select(`aikuthon_awards(rank, prize, team_name, ${EVENT})`)
      .eq("member_id", memberId),
    db.from("aikuthon_organizers").select(EVENT).eq("member_id", memberId),
  ]);
  type Event = Pick<Tables<"aikuthons">, "id" | "edition" | "name" | "task_title" | "starts_on">;
  const about = (event: Event) => ({
    anchor: aikuthonAnchor(event),
    event: event.name,
    task: event.task_title,
    month: event.starts_on.slice(0, 7).replace("-", "."),
    startsOn: event.starts_on,
  });
  const aikuthons: ProfileAikuthon[] = [
    ...(unwrap(won) ?? [])
      .map((entry) => entry.aikuthon_awards)
      .filter((award) => isRank(award.rank))
      .map((award) => ({
        ...about(award.aikuthons),
        part: "award" as const,
        rank: award.rank as Rank,
        prize: award.prize,
        teamName: award.team_name,
      })),
    ...(unwrap(ran) ?? []).map((entry) => ({
      ...about(entry.aikuthons),
      part: "organizer" as const,
    })),
  ]
    // Newest first; at one event, a placing before running it.
    .sort((a, b) => b.startsOn.localeCompare(a.startsOn) || a.part.localeCompare(b.part))
    .map(({ startsOn: _startsOn, ...entry }) => entry);

  const lectured = unwrap(
    await db
      .from("session_talk_speakers")
      .select(
        "session_talks(title, activity_sessions(title, kind, held_on, program_runs(seasons(name))))",
      )
      .eq("member_id", memberId),
  );
  const lectures = (lectured ?? [])
    .map((entry) => entry.session_talks)
    .filter((talk) => talk.activity_sessions.kind === PROGRAMS.deepintodeep.kind)
    .sort((a, b) => b.activity_sessions.held_on.localeCompare(a.activity_sessions.held_on))
    .map((talk): ProfileLecture => ({
      // A lecture belongs to its run's season; its session is called "12회" in the database.
      season: talk.activity_sessions.program_runs?.seasons.name ?? "",
      number: talk.activity_sessions.title,
      topic: talk.title,
      date: talk.activity_sessions.held_on,
    }));

  const news = await getNews({ memberId });

  return {
    projects,
    papers: news.filter((item) => item.kind === "paper"),
    awards: news.filter((item) => item.kind === "award"),
    aikuthons,
    lectures,
    subject: {
      id: row.id,
      name: row.name,
      generation: row.generations.name,
      department: row.department,
      grade: MEMBER_GRADES.includes(row.grade as MemberGrade) ? (row.grade as MemberGrade) : "ob",
      position: formatPositions(row.member_positions),
    },
    profile: row.member_profiles ? mapProfile(row.member_profiles) : emptyProfile,
  };
}

const NOT_A_MEMBER: ActionResult<never> = {
  ok: false,
  message: "학회원으로 확인된 계정만 프로필을 쓸 수 있습니다.",
};

/** The signed-in member's own profile, public or not. */
export async function getMyProfile(accessToken: string): Promise<ActionResult<ProfilePage>> {
  try {
    const db = createAdminClient();
    const memberId = await signedInMember(db, String(accessToken ?? ""));
    const page = memberId ? await loadPage(db, memberId) : null;
    return page ? { ok: true, message: "", data: page } : NOT_A_MEMBER;
  } catch (error) {
    console.error("[profile]", error);
    return FAILED;
  }
}

const NOT_FOUND = "프로필을 찾을 수 없습니다.";
const NOT_PUBLIC = "공개된 프로필이 없습니다.";

/**
 * A member's profile as anonymous visitors see it; fails for profiles that are
 * not public. Reads no cookies, so pages that call it stay static.
 */
export async function getPublicProfile(memberId: unknown): Promise<ActionResult<ProfilePage>> {
  const parsed = idSchema.safeParse(memberId);
  if (!parsed.success) return { ok: false, message: NOT_FOUND };
  try {
    const page = await loadPage(createAdminClient(), parsed.data);
    if (!page) return { ok: false, message: NOT_FOUND };
    return page.profile.isPublic
      ? { ok: true, message: "", data: page }
      : { ok: false, message: NOT_PUBLIC };
  } catch (error) {
    console.error("[profile]", error);
    return FAILED;
  }
}

/**
 * A member's profile for whoever is asking: public profiles for everyone, and
 * private ones too for an admin (a current officer, checked from the admin
 * session). For panels and pages opened in the browser.
 */
export async function getProfileForViewer(memberId: unknown): Promise<ActionResult<ProfilePage>> {
  const result = await getPublicProfile(memberId);
  if (result.ok || result.message !== NOT_PUBLIC || !(await getAdminSession())) return result;
  const page = await loadPage(createAdminClient(), String(memberId));
  return page ? { ok: true, message: "", data: page } : { ok: false, message: NOT_FOUND };
}

/** Whether a member with this id exists, public profile or not. */
export async function memberExists(memberId: unknown): Promise<boolean> {
  const parsed = idSchema.safeParse(memberId);
  if (!parsed.success) return false;
  const row = unwrap(
    await createAdminClient().from("members").select("id").eq("id", parsed.data).maybeSingle(),
  );
  return Boolean(row);
}

/** Issues a one-time URL for uploading a new profile picture straight to storage. */
export async function requestAvatarUpload(input: unknown): Promise<ActionResult<SignedUpload>> {
  const parsed = avatarUploadSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "요청이 올바르지 않습니다." };
  }
  const { accessToken, name, size } = parsed.data;
  const extension = fileExtension(name);
  if (!(IMAGE_EXTENSIONS as readonly string[]).includes(extension)) {
    return { ok: false, message: "PNG, JPG, WEBP, GIF 이미지만 올릴 수 있습니다." };
  }
  if (size > MAX_AVATAR_BYTES) {
    return {
      ok: false,
      message: `사진이 너무 큽니다. (최대 ${Math.round(MAX_AVATAR_BYTES / 1024 / 1024)}MB)`,
    };
  }

  try {
    const db = createAdminClient();
    const memberId = await signedInMember(db, accessToken);
    if (!memberId) return NOT_A_MEMBER;

    const path = createObjectKey("members", memberId, name, randomBytes(3).toString("hex"));
    return { ok: true, message: "", data: await signedUpload(path, size) };
  } catch (error) {
    console.error("[profile]", error);
    return FAILED;
  }
}

/** Saves the signed-in member's profile and refreshes the public member page. */
export async function saveMyProfile(input: unknown): Promise<ActionResult<ProfilePage>> {
  const parsed = profileSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "요청이 올바르지 않습니다." };
  }
  const { accessToken, avatarPath, ...fields } = parsed.data;

  try {
    const db = createAdminClient();
    const memberId = await signedInMember(db, accessToken);
    if (!memberId) return NOT_A_MEMBER;

    const previous = unwrap(
      await db
        .from("member_profiles")
        .select("avatar_path")
        .eq("member_id", memberId)
        .maybeSingle(),
    );
    // undefined keeps the current picture; a new key must be in this member's own folder.
    const nextAvatar = avatarPath === undefined ? (previous?.avatar_path ?? null) : avatarPath;
    if (nextAvatar && !isObjectKeyOf(nextAvatar, "members", memberId)) {
      return { ok: false, message: "프로필 사진을 다시 올려주세요." };
    }

    unwrap(
      await db.from("member_profiles").upsert({
        member_id: memberId,
        is_public: fields.isPublic,
        headline: fields.headline,
        tagline: fields.tagline,
        bio: fields.bio,
        avatar_path: nextAvatar,
        contact_email: fields.contactEmail,
        github_url: fields.githubUrl,
        instagram_url: fields.instagramUrl,
        linkedin_url: fields.linkedinUrl,
        website_url: fields.websiteUrl,
        focus: fields.focus,
        interests: fields.interests,
        skills: fields.skills,
        experience: fields.experience,
      }),
    );
    if (previous?.avatar_path && previous.avatar_path !== nextAvatar) {
      await removeObjects([previous.avatar_path]);
    }
    // The member page shows public profiles' links and opens them from the cards.
    revalidatePath("/members");
    revalidatePath(`/members/${memberId}`);

    const page = await loadPage(db, memberId);
    return page ? { ok: true, message: "프로필을 저장했습니다.", data: page } : FAILED;
  } catch (error) {
    console.error("[profile]", error);
    return FAILED;
  }
}
