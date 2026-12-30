import "server-only";

import { unwrap } from "@/lib/actions/admin-action";
import { renewFilePass } from "@/lib/auth/session";
import { isInsider } from "@/lib/members/access";
import { accessLevel } from "@/lib/members/access-level";
import type { createAdminClient } from "@/lib/supabase/admin-client";

type Db = ReturnType<typeof createAdminClient>;

/**
 * The roster member behind an access token. Server Actions are public
 * endpoints, so this lookup is what stops one member from reading or changing
 * another's private records: the member id never comes from the request.
 *
 * The answer also carries the member's file pass, so the pictures and slides it
 * names open at once.
 */
export async function signedInMember(db: Db, accessToken: string): Promise<string | null> {
  const { data } = await db.auth.getUser(accessToken);
  if (!data.user) return null;
  const link = unwrap(
    await db.from("member_accounts").select("member_id").eq("user_id", data.user.id).maybeSingle(),
  );
  if (!link) return null;
  await renewFilePass(link.member_id);
  return link.member_id;
}

/**
 * The member behind an access token when their right opens the members' side, the
 * Dashboard and projects (isInsider), with their roster name; null otherwise.
 */
export async function signedInInsider(
  db: Db,
  accessToken: string,
): Promise<{ id: string; name: string; grade: string } | null> {
  const memberId = await signedInMember(db, accessToken);
  if (!memberId) return null;
  const [level, member] = await Promise.all([
    accessLevel(db, memberId),
    db.from("members").select("id, name, grade").eq("id", memberId).maybeSingle().then(unwrap),
  ]);
  return member && isInsider(level) ? member : null;
}
