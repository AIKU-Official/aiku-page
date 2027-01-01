// Storage object naming and file-type rules shared by admin uploads and the
// maintenance scripts. Must stay free of server-only imports.

export const IMAGE_EXTENSIONS = [".gif", ".jpeg", ".jpg", ".png", ".webp"] as const;
// Slides are kept as PDF only (CLAUDE.md), so they open anywhere without Office.
export const PRESENTATION_EXTENSIONS = [".pdf"] as const;

export const CONTENT_TYPES: Record<string, string> = {
  ".gif": "image/gif",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".pdf": "application/pdf",
};

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export const MAX_PRESENTATION_BYTES = 50 * 1024 * 1024;

/** The bucket every upload goes to (an R2 bucket of the same name in production). */
export const UPLOAD_BUCKET = "aiku-uploads";

/** Top-level folders of the bucket, one per kind of content with uploads. */
export const UPLOAD_SCOPES = ["projects", "members", "talks"] as const;

export type UploadScope = (typeof UPLOAD_SCOPES)[number];

/** What a file is uploaded as: a picture, or slides (a PDF). */
export type UploadKind = "image" | "presentation";

/**
 * Why a file cannot be uploaded as `kind`, in Korean, or null when it can: the
 * one check of type and size for every upload, in the browser and on the server
 * that signs it. `maxBytes` is for a place with a limit of its own.
 */
export function uploadProblem(
  name: string,
  bytes: number,
  kind: UploadKind,
  maxBytes = kind === "presentation" ? MAX_PRESENTATION_BYTES : MAX_IMAGE_BYTES,
): string | null {
  const extension = fileExtension(name);
  const allowed: readonly string[] =
    kind === "presentation" ? PRESENTATION_EXTENSIONS : IMAGE_EXTENSIONS;
  if (!allowed.includes(extension)) {
    const formats = allowed.map((one) => one.slice(1).toUpperCase()).join(", ");
    return `지원하지 않는 파일 형식입니다: ${extension || name} (가능한 형식: ${formats})`;
  }
  if (bytes > maxBytes) {
    return `${name} 파일 용량이 제한을 초과했습니다. (최대 ${Math.round(maxBytes / 1024 / 1024)}MB)`;
  }
  return null;
}

/** Lower-cased extension including the dot (".pptx"), or "" when absent. */
export function fileExtension(fileName: string): string {
  const base = fileName.split(/[\\/]/).pop() ?? "";
  const dot = base.lastIndexOf(".");
  return dot > 0 ? base.slice(dot).toLowerCase() : "";
}

/**
 * ASCII-only version of a file name without its extension (Supabase Storage
 * rejects non-ASCII keys). Port of the legacy sanitize_filename.
 */
export function asciiBaseName(fileName: string): string {
  const base = fileName.split(/[\\/]/).pop() ?? "";
  const extension = fileExtension(base);
  const stem = extension ? base.slice(0, -extension.length) : base;
  return (
    stem
      .replace(/[^A-Za-z0-9_.-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "file"
  );
}

/** `projects/<id>/<timestamp>-<random>-<ascii-name>.<ext>` */
export function createObjectKey(
  scope: UploadScope,
  entityId: string,
  fileName: string,
  // 64 random bits, so that no key can be guessed from another.
  random: string = crypto.randomUUID().replace(/-/g, "").slice(0, 16),
  now: number = Date.now(),
): string {
  return `${scope}/${entityId}/${now}-${random}-${asciiBaseName(fileName)}${fileExtension(fileName)}`;
}

/**
 * When the file behind a key from `createObjectKey` was uploaded (ms), read from
 * the key itself so it survives copies between buckets; null for other keys.
 */
export function objectKeyUploadedAt(path: string): number | null {
  const stamp = /^(\d{13})-/.exec(path.split("/").pop() ?? "")?.[1];
  return stamp ? Number(stamp) : null;
}

/** True when `path` is an object key inside the folder of the given entity. */
export function isObjectKeyOf(path: string, scope: UploadScope, entityId: string): boolean {
  const prefix = `${scope}/${entityId}/`;
  return path.startsWith(prefix) && /^[A-Za-z0-9._-]+$/.test(path.slice(prefix.length));
}

/** A one-time permission to PUT one file into the bucket (see server.ts). */
export type SignedUpload = { path: string; url: string; contentType: string };

/** Sends `file` with a signed upload; throws when the bucket refuses it. */
export async function putUpload(upload: SignedUpload, file: Blob): Promise<void> {
  const response = await fetch(upload.url, {
    method: "PUT",
    headers: { "Content-Type": upload.contentType },
    body: file,
  });
  if (!response.ok) {
    throw new Error(`upload failed (${response.status})`);
  }
}

const objectKeyPattern = new RegExp(
  `^(?:${UPLOAD_SCOPES.join("|")})/[A-Za-z0-9-]+/[A-Za-z0-9._-]+$`,
);

/** True when `path` has the shape of an uploaded object's key. */
export function isObjectKey(path: string): boolean {
  return objectKeyPattern.test(path);
}
