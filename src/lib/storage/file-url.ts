// Where the site serves uploaded files. The bucket is private; these routes check
// who is asking (lib/auth/file-access.ts) before they hand a file over.

/** Both begin a file's address; the login page opens them as files, not as pages. */
const FILES = "/files/";
const DOWNLOAD = "/download?";

/** Address that shows an uploaded file: a picture in a page, or a PDF in the browser. */
export const storageFileUrl = (path: string) =>
  `${FILES}${path.split("/").map(encodeURIComponent).join("/")}`;

/** Link that downloads the file saved as `fileName`, its original (often Korean) name. */
export function storageDownloadUrl(path: string, fileName?: string | null): string {
  const name = fileName || path.split("/").pop() || "";
  return `${DOWNLOAD}${new URLSearchParams({ path, name })}`;
}

export const isFileAddress = (path: string) => path.startsWith(FILES) || path.startsWith(DOWNLOAD);
