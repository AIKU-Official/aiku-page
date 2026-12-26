import { AwsClient } from "aws4fetch";
import { z } from "zod";

import { UPLOAD_BUCKET } from "./keys";

// Uploaded files live in an S3-compatible bucket: Cloudflare R2 in production,
// the local Supabase stack's S3 endpoint in development. The site reaches it
// through server.ts and the maintenance scripts through openBucket(process.env);
// pages only build the site's own addresses (file-url.ts). The bucket itself is
// private: whoever reads a file goes through the site. Free of server-only imports.

const bucketEnvSchema = z.object({
  STORAGE_S3_ENDPOINT: z.url("STORAGE_S3_ENDPOINT가 필요합니다."),
  STORAGE_S3_REGION: z.string().min(1).default("auto"),
  STORAGE_S3_ACCESS_KEY_ID: z.string().min(1, "STORAGE_S3_ACCESS_KEY_ID가 필요합니다."),
  STORAGE_S3_SECRET_ACCESS_KEY: z.string().min(1, "STORAGE_S3_SECRET_ACCESS_KEY가 필요합니다."),
});

/** How long a signed upload or download URL lasts. */
export const SIGNED_URL_SECONDS = 10 * 60;

export type StoredObject = { key: string; bytes: number; modifiedAt: number };

/** `attachment` with the original (often Korean) name and an ASCII fallback. */
export function attachmentDisposition(fileName: string): string {
  const fallback = fileName.replace(/[^\x20-\x7e]+/g, "_").replace(/["\\]/g, "_") || "file";
  return `attachment; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}

const xmlValues = (xml: string, tag: string) =>
  [...xml.matchAll(new RegExp(`<${tag}>([^<]*)</${tag}>`, "g"))].map((match) =>
    match[1]
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&amp;/g, "&"),
  );

export type Bucket = ReturnType<typeof openBucket>;

/** The uploads bucket, configured by the STORAGE_S3_* variables of `env`. */
export function openBucket(env: Record<string, string | undefined>) {
  const parsed = bucketEnvSchema.safeParse(env);
  if (!parsed.success) {
    throw new Error(
      `파일 저장소 환경변수가 올바르지 않습니다.\n${parsed.error.issues
        .map((issue) => `- ${issue.path.join(".")}: ${issue.message}`)
        .join("\n")}`,
    );
  }
  const config = parsed.data;
  const client = new AwsClient({
    accessKeyId: config.STORAGE_S3_ACCESS_KEY_ID,
    secretAccessKey: config.STORAGE_S3_SECRET_ACCESS_KEY,
    service: "s3",
    region: config.STORAGE_S3_REGION,
  });
  const base = `${config.STORAGE_S3_ENDPOINT.replace(/\/+$/, "")}/${UPLOAD_BUCKET}`;
  const objectUrl = (key: string) =>
    new URL(`${base}/${key.split("/").map(encodeURIComponent).join("/")}`);

  return {
    /**
     * A URL the browser can PUT one file to for the next ten minutes. Its type
     * and exact size are part of the signature, so the bucket refuses any other
     * file than the one the server checked.
     */
    async signUpload(key: string, contentType: string, bytes: number): Promise<string> {
      const url = objectUrl(key);
      url.searchParams.set("X-Amz-Expires", String(SIGNED_URL_SECONDS));
      const signed = await client.sign(url, {
        method: "PUT",
        headers: { "content-type": contentType, "content-length": String(bytes) },
        aws: { signQuery: true, allHeaders: true },
      });
      return signed.url;
    },

    /** A short-lived URL of the object: shown in the browser, or saved as `fileName`. */
    async signRead(key: string, fileName?: string): Promise<string> {
      const url = objectUrl(key);
      url.searchParams.set("X-Amz-Expires", String(SIGNED_URL_SECONDS));
      if (fileName) {
        url.searchParams.set("response-content-disposition", attachmentDisposition(fileName));
      }
      const signed = await client.sign(url, { method: "GET", aws: { signQuery: true } });
      return signed.url;
    },

    /** The object itself, or null when there is none. */
    async read(key: string): Promise<ReadableStream | null> {
      const response = await client.fetch(objectUrl(key));
      if (response.status === 404) return null;
      if (!response.ok) throw new Error(`get ${key} failed (${response.status})`);
      return response.body;
    },

    /** The size of the object behind `key` (HEAD), or null when there is none. */
    async stat(key: string): Promise<{ bytes: number } | null> {
      const response = await client.fetch(objectUrl(key), { method: "HEAD" });
      if (response.status === 404) return null;
      if (!response.ok) {
        throw new Error(`head ${key} failed (${response.status})`);
      }
      return { bytes: Number(response.headers.get("content-length") ?? NaN) };
    },

    /** Deletes the objects; a key that is already gone counts as deleted. */
    async remove(keys: string[]): Promise<void> {
      const failures: string[] = [];
      await Promise.all(
        keys.map(async (key) => {
          const response = await client.fetch(objectUrl(key), { method: "DELETE" });
          if (!response.ok && response.status !== 404) {
            failures.push(`${key} (${response.status})`);
          }
        }),
      );
      if (failures.length) {
        throw new Error(`delete failed: ${failures.join(", ")}`);
      }
    },

    /** Every object under `prefix` (ListObjectsV2, followed page by page). */
    async list(prefix = ""): Promise<StoredObject[]> {
      const objects: StoredObject[] = [];
      let token: string | undefined;
      do {
        const url = new URL(base);
        url.searchParams.set("list-type", "2");
        if (prefix) url.searchParams.set("prefix", prefix);
        if (token) url.searchParams.set("continuation-token", token);
        const response = await client.fetch(url);
        const xml = await response.text();
        if (!response.ok) {
          throw new Error(`list ${prefix || "/"} failed (${response.status})`);
        }
        for (const entry of xml.match(/<Contents>[\s\S]*?<\/Contents>/g) ?? []) {
          objects.push({
            key: xmlValues(entry, "Key")[0],
            bytes: Number(xmlValues(entry, "Size")[0] ?? 0),
            modifiedAt: Date.parse(xmlValues(entry, "LastModified")[0] ?? "") || Date.now(),
          });
        }
        token =
          xmlValues(xml, "IsTruncated")[0] === "true"
            ? xmlValues(xml, "NextContinuationToken")[0]
            : undefined;
      } while (token);
      return objects;
    },
  };
}
