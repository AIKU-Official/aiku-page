import "server-only";

import { createAdminClient } from "@/lib/supabase/admin-client";

/**
 * Who holds the root's rights: shown as an icon beside their name wherever a member is named.
 * Rights given to anyone else apart from a position are shown on 운영자 alone.
 */
export async function rootMemberIds(): Promise<ReadonlySet<string>> {
  const { data, error } = await createAdminClient().rpc("root_member_ids");
  if (error) throw new Error(`루트 권한을 불러오지 못했습니다: ${error.message}`);
  return new Set(data ?? []);
}
