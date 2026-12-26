import { defaultUrlTransform } from "react-markdown";

import { UPLOAD_SCOPES } from "@/lib/storage/keys";
import { storageFileUrl } from "@/lib/storage/file-url";

/** Paths of objects uploaded through the admin (Storage keys). */
const storagePathPattern = new RegExp(`^(${UPLOAD_SCOPES.join("|")})/`);

export const isExternalUrl = (url: string) =>
  /^(https?:)?\/\//.test(url) || url.startsWith("mailto:");

/**
 * Resolves Storage paths used in project markdown to the site's file addresses, then applies
 * react-markdown's default sanitization (drops javascript:, data:, … URLs).
 */
export function markdownUrlTransform(url: string): string {
  const resolved = storagePathPattern.test(url) ? storageFileUrl(url) : url;
  return defaultUrlTransform(resolved);
}
