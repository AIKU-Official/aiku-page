import { z } from "zod";

import { filled, text } from "@/lib/validation";

import { type LinkKind, normalizeLink, PROFILE_LIMITS } from "./profile";

// Member profile -------------------------------------------------------------

const link = (kind: LinkKind, label: string) =>
  text(300)
    .transform((value) => normalizeLink(kind, value))
    .refine(
      (value) => value === "" || /^https?:\/\/\S+$/i.test(value),
      `${label} 주소가 올바르지 않습니다.`,
    )
    .transform((value) => value || null);

export const profileSchema = z.object({
  isPublic: z.boolean(),
  headline: text(120),
  tagline: text(120),
  bio: text(1200),
  /** Object key of a newly uploaded picture, null to remove, undefined to keep. */
  avatarPath: z.string().max(300).nullable().optional(),
  contactEmail: text(200)
    .refine(
      (value) => value === "" || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value),
      "이메일 주소가 올바르지 않습니다.",
    )
    .transform((value) => value || null),
  githubUrl: link("github", "GitHub"),
  instagramUrl: link("instagram", "Instagram"),
  linkedinUrl: link("linkedin", "LinkedIn"),
  websiteUrl: link("website", "웹사이트"),
  focus: z
    .array(text(PROFILE_LIMITS.keyword))
    .transform((tags) => [...new Set(tags.filter(Boolean))])
    .pipe(
      z
        .array(z.string())
        .max(PROFILE_LIMITS.focus, `키워드는 ${PROFILE_LIMITS.focus}개까지 입력할 수 있습니다.`),
    ),
  interests: z
    .array(z.object({ title: text(80), description: text(400) }))
    .transform(filled)
    .pipe(z.array(z.any()).max(PROFILE_LIMITS.interests)),
  skills: z
    .array(z.object({ label: text(40), items: text(400) }))
    .transform(filled)
    .pipe(z.array(z.any()).max(PROFILE_LIMITS.skills)),
  experience: z
    .array(z.object({ period: text(60), title: text(120), organization: text(160) }))
    .transform(filled)
    .pipe(z.array(z.any()).max(PROFILE_LIMITS.experience)),
});

/** A new picture, before it is uploaded. */
export const avatarUploadSchema = z.object({
  name: z.string().min(1).max(255),
  size: z.number().int().positive("빈 파일은 업로드할 수 없습니다."),
});
