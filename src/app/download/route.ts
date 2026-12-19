import { isObjectKey } from "@/lib/storage/keys";
import { uploadsBucket } from "@/lib/storage/server";

/**
 * GET /download?path=<object key>&name=<file name>: sends the browser to a
 * short-lived bucket URL that saves the file under its original name. Only the
 * site's own object keys are signed, and the files are public by URL anyway.
 */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const path = params.get("path") ?? "";
  if (!isObjectKey(path)) {
    return new Response("Not found", { status: 404 });
  }
  const name = (params.get("name") || path.split("/").pop() || "file").slice(0, 200);
  const url = await uploadsBucket().signDownload(path, name);
  return new Response(null, {
    status: 302,
    headers: { Location: url, "Cache-Control": "no-store" },
  });
}
