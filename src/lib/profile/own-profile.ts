import "server-only";

import { ActionError } from "@/lib/result";
import { isObjectKeyOf, type SignedUpload, uploadProblem } from "@/lib/storage/keys";
import { newUpload, removeObjects } from "@/lib/storage/server";

import { MAX_AVATAR_BYTES, type MemberProfile } from "./profile";
import { ProfileRepository } from "./repository";

/** A member's profile as they keep it themselves, with its picture in their own folder. */
export class OwnProfile {
  private readonly profiles = new ProfileRepository();

  constructor(private readonly memberId: string) {}

  /** Lets the browser upload a new picture straight to storage, once. */
  async newPicture(name: string, size: number): Promise<SignedUpload> {
    const problem = uploadProblem(name, size, "image", MAX_AVATAR_BYTES);
    if (problem) throw new ActionError(problem);
    return newUpload("members", this.memberId, name, size);
  }

  /** Saves the profile; a picture that was replaced is deleted. */
  async save({
    avatarPath,
    ...fields
  }: Omit<MemberProfile, "avatarPath"> & { avatarPath?: string | null }): Promise<void> {
    const previous = await this.profiles.avatarOf(this.memberId);
    // undefined keeps the current picture; a new key must be in this member's own folder.
    const picture = avatarPath === undefined ? previous : avatarPath;
    if (picture && !isObjectKeyOf(picture, "members", this.memberId)) {
      throw new ActionError("프로필 사진을 다시 업로드해 주세요.");
    }
    await this.profiles.save(this.memberId, { ...fields, avatarPath: picture });
    if (previous && previous !== picture) await removeObjects([previous]);
  }
}
