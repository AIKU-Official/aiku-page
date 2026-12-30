"use server";

import { parseInput, runAction } from "@/lib/actions/run-action";
import { Insider } from "@/lib/auth/callers";
import { getAdminSession } from "@/lib/auth/session";
import { ProfileRepository } from "@/lib/profile/repository";
import { type ProjectArchive, ProjectRepository } from "@/lib/projects/repository";
import type { ProfileProject, Project } from "@/lib/projects/types";
import { ActionError, type ActionResult } from "@/lib/result";
import { SeasonRepository } from "@/lib/seasons/repository";
import { idSchema } from "@/lib/validation";

/** Projects are for AIKU's members: whoever the members' side is open to. */
class ProjectViewer extends Insider {
  protected override readonly refusal = "프로젝트는 일반 권한 이상의 학회원만 볼 수 있습니다.";
}

const ask = (accessToken: unknown) => ({
  by: new ProjectViewer(accessToken),
  log: "projects",
  failed: "프로젝트를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.",
});

/** Every project with its season, for /projects. */
export async function getProjects(accessToken: unknown): Promise<ActionResult<ProjectArchive>> {
  return runAction(ask(accessToken), () => new ProjectRepository().archive());
}

/** One project, for its own page, with every season's name for its editor. */
export async function getProject(
  accessToken: unknown,
  id: unknown,
): Promise<ActionResult<{ project: Project; seasons: string[] }>> {
  return runAction(ask(accessToken), async () => {
    const wanted = parseInput(idSchema, id, "존재하지 않는 프로젝트입니다.");
    const [project, seasons] = await Promise.all([
      new ProjectRepository().find(wanted),
      new SeasonRepository().all(),
    ]);
    if (!project) throw new ActionError("존재하지 않는 프로젝트입니다.");
    return { project, seasons: seasons.map(({ name }) => name) };
  });
}

/**
 * The projects on a member's profile. A private profile keeps them to the member
 * themselves and to admins.
 */
export async function getMemberProjects(
  accessToken: unknown,
  memberId: unknown,
): Promise<ActionResult<ProfileProject[]>> {
  return runAction(ask(accessToken), async (viewer) => {
    const member = parseInput(idSchema, memberId, "프로필을 찾을 수 없습니다.");
    const open =
      viewer.id === member ||
      (await new ProfileRepository().isPublic(member)) ||
      (await getAdminSession());
    if (!open) throw new ActionError("공개된 프로필이 없습니다.");
    return new ProjectRepository().ofMember(member);
  });
}
