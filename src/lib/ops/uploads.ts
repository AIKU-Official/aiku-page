import { OpError, type Op, type OpUpload } from "@aiku/core";

import { SIGNED_URL_SECONDS } from "@/lib/storage/bucket";
import {
  CONTENT_TYPES,
  fileExtension,
  isObjectKey,
  uploadProblem,
  type UploadKind,
} from "@/lib/storage/keys";

/**
 * Files through operations (an `uploads` declaration in @aiku/core's catalog).
 * The database checks the kind and makes each object's key in a dry run; here
 * the gateway checks sizes and signs a PUT URL for each, and before the real
 * run makes sure every file is in the bucket. See the header of
 * supabase/migrations/20261222000070_ops_file_uploads.sql for the whole flow.
 */

/** What the gateway needs of the uploads bucket (bucket.ts). */
export type UploadBucket = {
  signUpload(key: string, contentType: string, bytes: number): Promise<string>;
  stat(key: string): Promise<{ bytes: number } | null>;
};

/** A file of a dry run's answer, as the database gives it. */
type PlannedUpload = { arg: string; index: number; name: string; bytes: number; path: string };

/** The same, with what the client needs to send the file. */
export type SignedOpUpload = PlannedUpload & {
  content_type: string;
  url: string;
  expires_in: number;
};

const KINDS: Record<OpUpload["kind"], UploadKind> = { pdf: "presentation", image: "image" };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function isPlanned(value: unknown): value is PlannedUpload {
  return (
    isRecord(value) &&
    typeof value.arg === "string" &&
    Number.isInteger(value.index) &&
    typeof value.name === "string" &&
    Number.isInteger(value.bytes) &&
    typeof value.path === "string"
  );
}

/**
 * A dry run's answer with a signed upload for each of its files, after checking
 * each against keys.ts: a file too big or of another type is refused with
 * OPS_INVALID_ARGS. Other answers come back as they are.
 */
export async function signPlannedUploads(
  op: Op,
  result: unknown,
  bucket: UploadBucket,
): Promise<unknown> {
  if (!op.uploads?.length || !isRecord(result) || result.dry_run !== true) return result;
  if (!Array.isArray(result.uploads)) return result;
  const planned = result.uploads.map((upload) => {
    // The database made these; anything else is its fault, not the caller's.
    const declared = isPlanned(upload) && op.uploads!.find((entry) => entry.arg === upload.arg);
    if (
      !declared ||
      !isObjectKey(upload.path) ||
      fileExtension(upload.path) !== fileExtension(upload.name)
    ) {
      throw new Error(`${op.name}: the database planned an upload of another shape`);
    }
    const problem = uploadProblem(upload.name, upload.bytes, KINDS[declared.kind]);
    if (problem) throw new OpError("OPS_INVALID_ARGS", problem);
    return upload;
  });
  const uploads: SignedOpUpload[] = await Promise.all(
    planned.map(async (upload) => {
      const contentType = CONTENT_TYPES[fileExtension(upload.path)];
      return {
        arg: upload.arg,
        index: upload.index,
        name: upload.name,
        bytes: upload.bytes,
        path: upload.path,
        content_type: contentType,
        url: await bucket.signUpload(upload.path, contentType, upload.bytes),
        expires_in: SIGNED_URL_SECONDS,
      };
    }),
  );
  return { ...result, uploads };
}

/** The upload items the caller sent in one argument. */
function itemsOf(upload: OpUpload, args: Record<string, unknown>): unknown[] {
  const value = args[upload.arg];
  if (upload.many) return Array.isArray(value) ? value : [];
  return value === undefined || value === null ? [] : [value];
}

/**
 * Before a real run of an operation that takes files: every item with a path
 * must have its object in the bucket, of exactly its size, or the run is
 * refused. Items without a path, or with one that is no object key, are left
 * to the database, which refuses them with its own words.
 */
export async function checkUploaded(
  op: Op,
  args: Record<string, unknown>,
  bucket: UploadBucket,
): Promise<void> {
  if (!op.uploads?.length || args.dry_run === true) return;
  const items = op.uploads
    .flatMap((upload) => itemsOf(upload, args))
    .filter(
      (item): item is { name: unknown; bytes: unknown; path: string } =>
        isRecord(item) && typeof item.path === "string" && isObjectKey(item.path),
    );
  const stored = await Promise.all(items.map((item) => bucket.stat(item.path)));
  const missing = items.find((item, index) => stored[index]?.bytes !== item.bytes);
  if (missing) {
    throw new OpError(
      "OPS_INVALID_ARGS",
      `파일이 아직 올라가지 않았습니다: ${typeof missing.name === "string" ? missing.name : missing.path}`,
    );
  }
}
