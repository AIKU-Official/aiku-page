import { publicEnv } from "@/lib/env.public";

import { UPLOAD_BUCKET } from "./keys";

// Where the bucket's files are publicly readable: the R2 bucket's public URL in
// production (NEXT_PUBLIC_STORAGE_URL), the local Supabase stack otherwise.
export const storageBaseUrl = (
  publicEnv.storageUrl || `${publicEnv.supabaseUrl}/storage/v1/object/public/${UPLOAD_BUCKET}`
).replace(/\/+$/, "");

const encodePath = (path: string) => path.split("/").map(encodeURIComponent).join("/");

/** Public URL of an object in the uploads bucket. */
export function storagePublicUrl(path: string): string {
  return `${storageBaseUrl}/${encodePath(path)}`;
}

/**
 * Link that downloads the file saved as `fileName`. Cross-origin links ignore
 * the HTML `download` attribute, so /download signs a bucket URL that sets
 * Content-Disposition, which keeps the original Korean file name.
 */
export function storageDownloadUrl(path: string, fileName?: string | null): string {
  const name = fileName || path.split("/").pop() || "";
  return `/download?${new URLSearchParams({ path, name })}`;
}
