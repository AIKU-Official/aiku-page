import "server-only";

import { ActionError } from "@/lib/result";
import {
  fileExtension,
  IMAGE_EXTENSIONS,
  isObjectKeyOf,
  type SignedUpload,
} from "@/lib/storage/keys";
import { newUpload, removeObjects } from "@/lib/storage/server";

import { MAX_AVATAR_BYTES, type MemberProfile } from "./profile";
import { ProfileRepository } from "./repository";

/** A member's profile as they keep it themselves, with its picture in their own folder. */
export class OwnProfile {
  private readonly profiles = new ProfileRepository();

  constructor(private readonly memberId: string) {}

  /** Lets the browser upload a new picture straight to storage, once. */
  async newPicture(name: string, size: number): Promise<SignedUpload> {
    if (!(IMAGE_EXTENSIONS as readonly string[]).includes(fileExtension(name))) {
      throw new ActionError("PNG, JPG, WEBP, GIF 이미지만 업로드할 수 있습니다.");
    }
    if (size > MAX_AVATAR_BYTES) {
      throw new ActionError(
        `사진 용량이 제한을 초과했습니다. (최대 ${Math.round(MAX_AVATAR_BYTES / 1024 / 1024)}MB)`,
      );
    }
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
