"use server";

import { randomBytes } from "node:crypto";

import { z } from "zod";

import { ActionError, adminAction } from "@/lib/actions/admin-action";
import type { ActionResult } from "@/lib/actions/result";
import {
  createObjectKey,
  isObjectKeyOf,
  type SignedUpload,
  UPLOAD_SCOPES,
  type UploadScope,
  uploadProblem,
} from "@/lib/storage/keys";
import { removeObjects, signedUpload } from "@/lib/storage/server";
import { idSchema, uploadRequestSchema } from "@/lib/validators";

/**
 * Issues one-time signed URLs so the browser can upload straight to the
 * bucket. Files never pass through this server, which keeps large decks
 * clear of the serverless request size limit.
 */
export async function requestUploadUrls(input: unknown): Promise<ActionResult<SignedUpload[]>> {
  return adminAction(
    { schema: uploadRequestSchema, input, root: true },
    async ({ scope, entityId, files }) => {
      const uploads: SignedUpload[] = [];

      for (const file of files) {
        if (file.kind === "presentation" && scope !== "projects") {
          throw new ActionError("발표자료는 프로젝트에만 업로드할 수 있습니다.");
        }
        const problem = uploadProblem(file.name, file.size, file.kind);
        if (problem) {
          throw new ActionError(problem);
        }

        const path = createObjectKey(scope, entityId, file.name, randomBytes(3).toString("hex"));
        uploads.push(await signedUpload(path, file.size));
      }

      return { message: "업로드를 준비했습니다.", data: uploads };
    },
  );
}

const discardSchema = z.object({
  scope: z.enum(UPLOAD_SCOPES),
  entityId: idSchema,
  paths: z.array(z.string()).max(30),
});

/** Removes files uploaded for a save that then failed. */
export async function discardUploads(input: {
  scope: UploadScope;
  entityId: string;
  paths: string[];
}): Promise<ActionResult> {
  return adminAction(
    { schema: discardSchema, input, root: true },
    async ({ scope, entityId, paths }) => {
      await removeObjects(paths.filter((path) => isObjectKeyOf(path, scope, entityId)));
      return { message: "업로드한 파일을 정리했습니다." };
    },
  );
}
