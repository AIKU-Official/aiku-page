import { z } from "zod";

import { idSchema, memberToken, text } from "@/lib/validation";

import { isProgram, type ProgramSlug } from "./programs";
import { TALK_LIMITS } from "./session-page";

/** A program's place in the address, "senior-momentum". */
export const programSchema = z.custom<ProgramSlug>(
  (slug) => typeof slug === "string" && isProgram(slug),
);

/** A presenter adding their talk to a session, in one of its run's tracks where it has tracks. */
export const addTalkSchema = z.object({
  accessToken: memberToken,
  sessionId: idSchema,
  trackId: idSchema.nullable().default(null),
});
export const talkTargetSchema = z.object({ accessToken: memberToken, talkId: idSchema });
export const talkFileTargetSchema = z.object({ accessToken: memberToken, fileId: idSchema });

/** A presenter's own talk: its title and keywords ("Topic" on the Notion pages). */
export const talkSchema = talkTargetSchema.extend({
  title: text(TALK_LIMITS.title),
  keywords: z
    .array(text(TALK_LIMITS.keyword))
    .transform((keywords) => [...new Set(keywords.filter(Boolean))])
    .pipe(
      z
        .array(z.string())
        .max(TALK_LIMITS.keywords, `키워드는 ${TALK_LIMITS.keywords}개까지 입력할 수 있습니다.`),
    ),
});

export const talkUploadSchema = talkTargetSchema.extend({
  name: z.string().min(1).max(255),
  size: z.number().int().positive("빈 파일은 업로드할 수 없습니다."),
});

export const talkFileSchema = talkTargetSchema.extend({
  path: z.string().max(300),
  name: z.string().trim().min(1).max(255),
  bytes: z.number().int().positive(),
});
