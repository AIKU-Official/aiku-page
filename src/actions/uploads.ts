"use server";

import { adminAction } from "@/lib/actions/admin-action";
import { Reply } from "@/lib/actions/run-action";
import { ActionError, type ActionResult } from "@/lib/result";
import {
  isObjectKeyOf,
  type SignedUpload,
  uploadProblem,
  type UploadScope,
} from "@/lib/storage/keys";
import { discardSchema, uploadRequestSchema } from "@/lib/storage/schemas";
import { newUpload, removeObjects } from "@/lib/storage/server";

/**
 * Issues one-time signed URLs so the browser can upload straight to the
 * bucket. Files never pass through this server, which keeps large decks
 * clear of the serverless request size limit.
 */
export async function requestUploadUrls(input: unknown): Promise<ActionResult<SignedUpload[]>> {
  return adminAction(
    { schema: uploadRequestSchema, input, root: true },
    async ({ scope, entityId, files }) => {
      for (const { name, size, kind } of files) {
        const problem =
          kind === "presentation" && scope !== "projects"
            ? "발표자료는 프로젝트에만 업로드할 수 있습니다."
            : uploadProblem(name, size, kind);
        if (problem) throw new ActionError(problem);
      }
      const uploads = files.map(({ name, size }) => newUpload(scope, entityId, name, size));
      return new Reply("업로드를 준비했습니다.", await Promise.all(uploads));
    },
  );
}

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
      return new Reply("업로드한 파일을 정리했습니다.", undefined);
    },
  );
}
