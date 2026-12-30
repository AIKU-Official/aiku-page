import { fileAccess, refuseFile } from "@/lib/auth/file-access";
import { SIGNED_URL_SECONDS } from "@/lib/storage/bucket";
import { CONTENT_TYPES, fileExtension } from "@/lib/storage/keys";
import { uploadsBucket } from "@/lib/storage/server";

/**
 * GET /files/<object key>: an uploaded file, for those who may see it. A picture
 * everyone may see is sent from here and cached, as public pages show it; the rest
 * go through a bucket URL that lasts minutes, which the browser reuses meanwhile.
 */
export async function GET(request: Request, { params }: RouteContext<"/files/[...key]">) {
  const key = (await params).key.join("/");
  const access = await fileAccess(key);
  if (access === "public") {
    const body = await uploadsBucket().read(key);
    if (!body) return refuseFile(request, "not-found");
    return new Response(body, {
      headers: {
        "Content-Type": CONTENT_TYPES[fileExtension(key)] ?? "application/octet-stream",
        // An hour, as the public pages: a profile made private closes its picture too.
        "Cache-Control": "public, max-age=3600, s-maxage=3600",
      },
    });
  }
  if (access !== "member") return refuseFile(request, access);
  return new Response(null, {
    status: 302,
    headers: {
      Location: await uploadsBucket().signRead(key),
      "Cache-Control": `private, max-age=${SIGNED_URL_SECONDS / 2}`,
    },
  });
}
