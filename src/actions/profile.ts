"use server";

import { parseInput, Reply, runAction } from "@/lib/actions/run-action";
import { Anyone, SignedInMember, tokenIn } from "@/lib/auth/callers";
import { getAdminSession } from "@/lib/auth/session";
import { revalidateContent } from "@/lib/cache/content-paths";
import { OwnProfile } from "@/lib/profile/own-profile";
import { type ProfilePage, ProfileRepository } from "@/lib/profile/repository";
import { avatarUploadSchema, profileSchema } from "@/lib/profile/schemas";
import { ActionError, type ActionResult } from "@/lib/result";
import type { SignedUpload } from "@/lib/storage/keys";
import { idSchema } from "@/lib/validation";

const NOT_A_MEMBER = "학회원으로 확인된 계정만 프로필을 이용할 수 있습니다.";
const NOT_FOUND = "프로필을 찾을 수 없습니다.";
const NOT_PUBLIC = "공개된 프로필이 없습니다.";

/** A member, for their own profile: whose it is comes from their token alone. */
class ProfileOwner extends SignedInMember {
  protected override readonly refusal = NOT_A_MEMBER;
}

/** The page of a profile that there has to be. */
async function pageOf(memberId: string, missing: string): Promise<ProfilePage> {
  const page = await new ProfileRepository().page(memberId);
  if (!page) throw new ActionError(missing);
  return page;
}

/** The signed-in member's own profile, public or not. */
export async function getMyProfile(accessToken: unknown): Promise<ActionResult<ProfilePage>> {
  return runAction({ by: new ProfileOwner(accessToken), log: "profile" }, ({ id }) =>
    pageOf(id, NOT_A_MEMBER),
  );
}

/**
 * A member's profile as anonymous visitors see it; fails for profiles that are
 * not public. Reads no cookies, so pages that call it stay static.
 */
export async function getPublicProfile(memberId: unknown): Promise<ActionResult<ProfilePage>> {
  return runAction({ by: new Anyone(), log: "profile" }, async () => {
    const page = await pageOf(parseInput(idSchema, memberId, NOT_FOUND), NOT_FOUND);
    if (!page.profile.isPublic) throw new ActionError(NOT_PUBLIC);
    return page;
  });
}

/**
 * A member's profile for whoever is asking: public profiles for everyone, and
 * private ones too for an admin (a current officer, checked from the admin
 * session). For panels and pages opened in the browser.
 */
export async function getProfileForViewer(memberId: unknown): Promise<ActionResult<ProfilePage>> {
  return runAction({ by: new Anyone(), log: "profile" }, async () => {
    const page = await pageOf(parseInput(idSchema, memberId, NOT_FOUND), NOT_FOUND);
    if (!page.profile.isPublic && !(await getAdminSession())) throw new ActionError(NOT_PUBLIC);
    return page;
  });
}

/** Issues a one-time URL for uploading a new profile picture straight to storage. */
export async function requestAvatarUpload(input: unknown): Promise<ActionResult<SignedUpload>> {
  return runAction({ by: new ProfileOwner(tokenIn(input)), log: "profile" }, ({ id }) => {
    const { name, size } = parseInput(avatarUploadSchema, input);
    return new OwnProfile(id).newPicture(name, size);
  });
}

/** Saves the signed-in member's profile and refreshes the public member page. */
export async function saveMyProfile(input: unknown): Promise<ActionResult<ProfilePage>> {
  return runAction({ by: new ProfileOwner(tokenIn(input)), log: "profile" }, async ({ id }) => {
    await new OwnProfile(id).save(parseInput(profileSchema, input));
    // Their name card is on every page that names people.
    revalidateContent(["members"]);
    return new Reply("프로필을 저장했습니다.", await pageOf(id, NOT_A_MEMBER));
  });
}
