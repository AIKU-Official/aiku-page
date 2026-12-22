import { discardUploads, requestUploadUrls } from "@/actions/uploads";
import { putUpload, uploadProblem, type UploadKind, type UploadScope } from "@/lib/storage/keys";

export type PendingFile = { file: File; kind: UploadKind };

/** Non-empty files picked in a file input. */
export function pickedFiles(formData: FormData, name: string): File[] {
  return formData
    .getAll(name)
    .filter((value): value is File => value instanceof File && value.size > 0);
}

/** Same checks as the server, run first so the admin gets instant feedback. */
function checkFile({ file, kind }: PendingFile): string | null {
  return uploadProblem(file.name, file.size, kind);
}

/**
 * Uploads files straight from the browser to the bucket using signed
 * upload URLs and returns their object keys in the same order. On failure the
 * files uploaded so far are removed again and an Error with a Korean message
 * is thrown.
 */
export async function uploadFiles(
  scope: UploadScope,
  entityId: string,
  files: PendingFile[],
  onProgress: (done: number, total: number) => void,
): Promise<string[]> {
  if (!files.length) {
    return [];
  }

  const invalid = files.map(checkFile).find(Boolean);
  if (invalid) {
    throw new Error(invalid);
  }

  const request = await requestUploadUrls({
    scope,
    entityId,
    files: files.map(({ file, kind }) => ({ name: file.name, size: file.size, kind })),
  });
  if (!request.ok) {
    throw new Error(request.message);
  }

  const uploaded: string[] = [];
  try {
    onProgress(0, files.length);
    for (const [index, upload] of request.data.entries()) {
      const { file } = files[index];
      try {
        await putUpload(upload, file);
      } catch (error) {
        throw new Error(
          `${file.name} 파일을 업로드하지 못했습니다. (${error instanceof Error ? error.message : error})`,
        );
      }
      uploaded.push(upload.path);
      onProgress(index + 1, files.length);
    }
  } catch (error) {
    await cleanUpUploads(scope, entityId, uploaded);
    throw error;
  }

  return uploaded;
}

export async function cleanUpUploads(scope: UploadScope, entityId: string, paths: string[]) {
  if (paths.length) {
    await discardUploads({ scope, entityId, paths });
  }
}
