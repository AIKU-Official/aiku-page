import { fileAccess, refuseFile } from "@/lib/auth/file-access";
import { uploadsBucket } from "@/lib/storage/server";

/**
 * GET /download?path=<object key>&name=<file name>: for those who may see the
 * file, sends the browser to a short-lived bucket URL that saves it under its
 * original name.
 */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const path = params.get("path") ?? "";
  const access = await fileAccess(path);
  if (access !== "public" && access !== "member") return refuseFile(request, access);
  const name = (params.get("name") || path.split("/").pop() || "file").slice(0, 200);
  return new Response(null, {
    status: 302,
    headers: { Location: await uploadsBucket().signRead(path, name), "Cache-Control": "no-store" },
  });
}
