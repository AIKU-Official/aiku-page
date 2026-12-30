import "server-only";

import { unwrap } from "@/lib/actions/admin-action";
import { loginHref } from "@/lib/auth/return-to";
import { filePassMember } from "@/lib/auth/session";
import { isSiteAdmin } from "@/lib/members/officers";
import { canUseStudio } from "@/lib/members/studio";
import { createAdminClient } from "@/lib/supabase/admin-client";

import { isObjectKey, type UploadScope } from "./keys";

/**
 * Who may open an uploaded file, asked by every route that hands one over. The
 * member is looked up each time, so someone taken off the roster loses the files
 * at once, whatever cookie they still hold.
 *
 *   members/   everyone while the profile it belongs to is public, else that member
 *              and the site's admins, as the profile itself
 *   projects/  members of the roster, OB included, as the project pages
 *   talks/     those who may use the Dashboard, as the session pages
 */
export type FileAccess =
  /** Anyone may see it, so it may also be cached for anyone. */
  | "public"
  | "member"
  /** Not signed in as a member, so signing in may help. */
  | "signed-out"
  /** Signed in as a member who may not see it. */
  | "refused"
  | "not-found";

export async function fileAccess(key: string): Promise<FileAccess> {
  if (!isObjectKey(key)) return "not-found";
  const [scope, owner] = key.split("/");
  const db = createAdminClient();
  if (scope === "members") {
    const shown = unwrap(
      await db
        .from("member_profiles")
        .select("member_id")
        .eq("avatar_path", key)
        .eq("is_public", true)
        .maybeSingle(),
    );
    if (shown) return "public";
  }
  const memberId = await filePassMember();
  const member =
    memberId && unwrap(await db.from("members").select("grade").eq("id", memberId).maybeSingle());
  if (!memberId || !member) return "signed-out";
  const allowed: Record<UploadScope, () => boolean | Promise<boolean>> = {
    members: () => owner === memberId || isSiteAdmin(db, memberId),
    projects: () => true,
    talks: () => canUseStudio(member.grade),
  };
  return (await allowed[scope as UploadScope]()) ? "member" : "refused";
}

/** The answer to someone who may not have the file: a person is sent to sign in and back. */
export function refuseFile(request: Request, access: FileAccess): Response {
  const headers = { "Cache-Control": "no-store" };
  if (access === "signed-out" && request.headers.get("sec-fetch-dest") !== "image") {
    const { pathname, search } = new URL(request.url);
    return new Response(null, {
      status: 302,
      headers: { ...headers, Location: loginHref(`${pathname}${search}`) },
    });
  }
  return access === "not-found"
    ? new Response("존재하지 않는 파일입니다.", { status: 404, headers })
    : new Response("이 파일을 볼 수 있는 학회원이 아닙니다.", { status: 403, headers });
}
