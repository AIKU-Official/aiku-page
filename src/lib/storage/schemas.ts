import { z } from "zod";

import { UPLOAD_SCOPES } from "@/lib/storage/keys";
import { idSchema } from "@/lib/validation";

// Uploads ------------------------------------------------------------------

export const uploadRequestSchema = z.object({
  scope: z.enum(UPLOAD_SCOPES),
  entityId: idSchema,
  files: z
    .array(
      z.object({
        name: z.string().min(1).max(255),
        size: z.number().int().positive("빈 파일은 업로드할 수 없습니다."),
        kind: z.enum(["image", "presentation"]),
      }),
    )
    .min(1)
    .max(30),
});

/** The files of a save that failed, by what they were uploaded for. */
export const discardSchema = z.object({
  scope: z.enum(UPLOAD_SCOPES),
  entityId: idSchema,
  paths: z.array(z.string()).max(30),
});
