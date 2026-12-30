"use server";

import type { ActionResult } from "@/lib/actions/result";
import { unwrap } from "@/lib/actions/admin-action";
import { getAdminSession } from "@/lib/auth/session";
import type { ProfileProject } from "@/lib/members/profile";
import { signedInMember } from "@/lib/members/signed-in";
import {
  loadMemberProjects,
  loadProject,
  loadProjectArchive,
  loadSeasonNames,
  type ProjectArchive,
} from "@/lib/projects/load";
import { createAdminClient } from "@/lib/supabase/admin-client";
import type { Project } from "@/lib/types";
import { idSchema } from "@/lib/validators";

const NOT_A_MEMBER = "프로젝트는 로그인한 학회원만 볼 수 있습니다.";
const FAILED = "프로젝트를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.";

/** Every project with its season, for /projects. Members of the roster only, OB included. */
export async function getProjects(accessToken: unknown): Promise<ActionResult<ProjectArchive>> {
  try {
    const db = createAdminClient();
    if (!(await signedInMember(db, String(accessToken ?? ""))))
      return { ok: false, message: NOT_A_MEMBER };
    return { ok: true, message: "", data: await loadProjectArchive(db) };
  } catch (error) {
    console.error("[projects]", error);
    return { ok: false, message: FAILED };
  }
}

/** One project, for its own page, with every season's name for its editor. Members of the roster only, OB included. */
export async function getProject(
  accessToken: unknown,
  id: unknown,
): Promise<ActionResult<{ project: Project; seasons: string[] }>> {
  try {
    const db = createAdminClient();
    if (!(await signedInMember(db, String(accessToken ?? ""))))
      return { ok: false, message: NOT_A_MEMBER };
    const parsed = idSchema.safeParse(id);
    const [project, seasons] = await Promise.all([
      parsed.success ? loadProject(db, parsed.data) : null,
      loadSeasonNames(db),
    ]);
    return project
      ? { ok: true, message: "", data: { project, seasons } }
      : { ok: false, message: "존재하지 않는 프로젝트입니다." };
  } catch (error) {
    console.error("[project]", error);
    return { ok: false, message: FAILED };
  }
}

/**
 * The projects on a member's profile, for a signed-in member of the roster. A
 * private profile keeps them to the member themselves and to admins.
 */
export async function getMemberProjects(
  accessToken: unknown,
  memberId: unknown,
): Promise<ActionResult<ProfileProject[]>> {
  try {
    const db = createAdminClient();
    const viewer = await signedInMember(db, String(accessToken ?? ""));
    if (!viewer) return { ok: false, message: NOT_A_MEMBER };
    const parsed = idSchema.safeParse(memberId);
    if (!parsed.success) return { ok: false, message: "프로필을 찾을 수 없습니다." };
    const profile = unwrap(
      await db
        .from("member_profiles")
        .select("is_public")
        .eq("member_id", parsed.data)
        .maybeSingle(),
    );
    const open = viewer === parsed.data || profile?.is_public || (await getAdminSession());
    return open
      ? { ok: true, message: "", data: await loadMemberProjects(db, parsed.data) }
      : { ok: false, message: "공개된 프로필이 없습니다." };
  } catch (error) {
    console.error("[member projects]", error);
    return { ok: false, message: FAILED };
  }
}
