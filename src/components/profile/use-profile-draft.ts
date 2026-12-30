"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { requestAvatarUpload, saveMyProfile } from "@/actions/profile";
import type { Status } from "@/components/ui/StatusMessage";
import { refreshMemberAccount } from "@/lib/auth/member";
import { currentAccessToken } from "@/lib/auth/signed-in-data";
import {
  draftedProfile,
  profileDraft,
  type ProfileDraft,
  type ProfileText,
} from "@/lib/profile/draft";
import { MAX_AVATAR_BYTES, type MemberProfile } from "@/lib/profile/profile";
import { answerOf } from "@/lib/result";
import { storageFileUrl } from "@/lib/storage/file-url";
import { putUpload } from "@/lib/storage/keys";

export const MAX_AVATAR_MB = Math.round(MAX_AVATAR_BYTES / 1024 / 1024);

/** The member's profile while they edit it: its picture, what is unsaved, and the save. */
export function useProfileDraft(profile: MemberProfile) {
  const router = useRouter();
  const [saved] = useState<ProfileDraft>(() => profileDraft(profile));
  const [draft, setDraft] = useState(saved);
  const [status, setStatus] = useState<Status>(null);
  // Which action is running; its button shows the progress and all are disabled meanwhile.
  const [task, setTask] = useState<"upload" | "save" | null>(null);
  // Local preview of a picture chosen in this visit.
  const [preview, setPreview] = useState<string | null>(null);
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

  const set = <K extends keyof ProfileDraft>(key: K, value: ProfileDraft[K]) =>
    setDraft((current) => ({ ...current, [key]: value }));

  /** The props of the field one text is typed in. */
  const text = (key: ProfileText) => ({
    value: draft[key],
    onChange: (event: { target: { value: string } }) => set(key, event.target.value),
  });

  const chooseAvatar = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_AVATAR_BYTES) {
      setStatus({
        tone: "error",
        message: `사진 용량이 제한을 초과했습니다. (최대 ${MAX_AVATAR_MB}MB)`,
      });
      return;
    }
    setTask("upload");
    setStatus(null);
    const request = await answerOf(
      currentAccessToken().then((accessToken) =>
        requestAvatarUpload({ accessToken, name: file.name, size: file.size }),
      ),
    );
    if (!request.ok) {
      setTask(null);
      setStatus({ tone: "error", message: request.message });
      return;
    }
    const uploaded = await putUpload(request.data, file).then(
      () => true,
      () => false,
    );
    setTask(null);
    if (!uploaded) {
      setStatus({ tone: "error", message: "사진을 업로드하지 못했습니다. 다시 시도해 주세요." });
      return;
    }
    set("avatarPath", request.data.path);
    setPreview(URL.createObjectURL(file));
    setStatus({ tone: "info", message: "사진을 업로드했습니다. 저장해야 반영됩니다." });
  };

  const removeAvatar = () => {
    set("avatarPath", null);
    setPreview(null);
  };

  const save = async () => {
    setTask("save");
    setStatus(null);
    const result = await answerOf(
      currentAccessToken().then((accessToken) =>
        saveMyProfile({ ...draftedProfile(draft), accessToken }),
      ),
    );
    if (!result.ok) {
      setTask(null);
      setStatus({ tone: "error", message: result.message });
      return;
    }
    // The header picture follows the profile picture.
    await refreshMemberAccount();
    router.push("/profile");
  };

  return {
    draft,
    set,
    text,
    unsaved: JSON.stringify(draft) !== JSON.stringify(saved),
    avatarSrc: preview ?? (draft.avatarPath ? storageFileUrl(draft.avatarPath) : null),
    chooseAvatar,
    removeAvatar,
    save,
    status,
    task,
  };
}
