import "server-only";

import { unwrap } from "@/lib/actions/admin-action";
import { canUseStudio } from "@/lib/members/studio";
import type { createAdminClient } from "@/lib/supabase/admin-client";

type Db = ReturnType<typeof createAdminClient>;

/**
 * The roster member behind an access token. Server Actions are public
 * endpoints, so this lookup is what stops one member from reading or changing
 * another's private records: the member id never comes from the request.
 */
export async function signedInMember(db: Db, accessToken: string): Promise<string | null> {
  const { data } = await db.auth.getUser(accessToken);
  if (!data.user) return null;
  const link = unwrap(
    await db.from("member_accounts").select("member_id").eq("user_id", data.user.id).maybeSingle(),
  );
  return link?.member_id ?? null;
}

/**
 * The member behind an access token when they may use the Dashboard (주니어,
 * 시니어, 활동 OB), with their roster name; null otherwise.
 */
export async function signedInStudioMember(
  db: Db,
  accessToken: string,
): Promise<{ id: string; name: string; grade: string } | null> {
  const memberId = await signedInMember(db, accessToken);
  if (!memberId) return null;
  const member = unwrap(
    await db.from("members").select("id, name, grade").eq("id", memberId).maybeSingle(),
  );
  return member && canUseStudio(member.grade)
    ? { id: member.id, name: member.name, grade: member.grade }
    : null;
}
