import "server-only";

import { randomBytes } from "node:crypto";

import { openBucket, type Bucket } from "./bucket";
import {
  CONTENT_TYPES,
  createObjectKey,
  fileExtension,
  type SignedUpload,
  type UploadScope,
} from "./keys";

let bucket: Bucket | undefined;

/** The uploads bucket, configured from the server's environment on first use. */
export function uploadsBucket(): Bucket {
  bucket ??= openBucket(process.env);
  return bucket;
}

/** A signed upload for the object `path`, which the browser sends with putUpload. */
export async function signedUpload(path: string, bytes: number): Promise<SignedUpload> {
  const contentType = CONTENT_TYPES[fileExtension(path)];
  if (!contentType) {
    throw new Error(`no content type for ${path}`);
  }
  return { path, contentType, url: await uploadsBucket().signUpload(path, contentType, bytes) };
}

/** A signed upload for a new file of an entity, under a key of its own. */
export function newUpload(
  scope: UploadScope,
  entityId: string,
  fileName: string,
  bytes: number,
): Promise<SignedUpload> {
  const path = createObjectKey(scope, entityId, fileName, randomBytes(3).toString("hex"));
  return signedUpload(path, bytes);
}

// Best-effort cleanup: a failed delete leaves an orphaned file behind (which
// `pnpm storage:gc` can remove later) but must not fail the change it follows.
export async function removeObjects(paths: string[]): Promise<void> {
  const unique = [...new Set(paths.filter(Boolean))];
  if (!unique.length) {
    return;
  }
  try {
    await uploadsBucket().remove(unique);
  } catch (error) {
    console.error("[storage] remove failed", unique, error);
  }
}
