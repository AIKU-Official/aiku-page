import "server-only";

import { OpError } from "@aiku/core";
import { type AgentConnection, connectAgent, readAgentEnv } from "@aiku/core/postgres";

import { revalidateContent } from "@/lib/cache/content-paths";
import { currentTitles, POSITION_SELECT } from "@/lib/members/positions";
import { oauthStore } from "@/lib/oauth/store";
import { uploadsBucket } from "@/lib/storage/server";
import { createAdminClient } from "@/lib/supabase/admin-client";
import { MEMBER_GRADE_LABELS, type MemberGrade } from "@/lib/types";

import type { ActorProfile, GatewayDeps, RunDeps } from "./gateway";

let agent: AgentConnection | undefined;

/**
 * The gateway's connection as aiku_agent: AIKU_AGENT_DB_URL (in production the
 * Supabase pooler, over TLS), or locally .env.agent.local from
 * `pnpm db:agent:local`. One small pool per server instance.
 */
function agentConnection(): AgentConnection {
  if (!agent) {
    const { url } = readAgentEnv(process.cwd());
    if (!url) throw new OpError("OPS_UNAVAILABLE", "AIKU_AGENT_DB_URL이 없습니다.");
    agent = connectAgent({ url, remote: true, max: 3 });
  }
  return agent;
}

/** The member's grade and their titles in the newest generation, read through service_role. */
async function actorProfile(memberId: string): Promise<ActorProfile> {
  const db = createAdminClient();
  const [member, newest] = await Promise.all([
    db
      .from("members")
      .select(`grade, ${POSITION_SELECT}` as const)
      .eq("id", memberId)
      .single(),
    db.from("generations").select("number").order("number", { ascending: false }).limit(1).single(),
  ]);
  if (member.error) throw member.error;
  if (newest.error) throw newest.error;
  const grade = member.data.grade as MemberGrade;
  return {
    grade,
    gradeLabel: MEMBER_GRADE_LABELS[grade] ?? grade,
    positions: currentTitles(member.data.member_positions, newest.data.number),
  };
}

/** The gateway's real dependencies: the OAuth tokens through service_role, operations as aiku_agent. */
export function gatewayDeps(): GatewayDeps {
  return {
    tokenActor: (accessHash) => oauthStore().tokenActor(accessHash),
    allowed: (actorId, capabilities) => agentConnection().allowed(actorId, capabilities),
    run: (actorId, op, args) => agentConnection().run(actorId, op, args),
    profile: actorProfile,
  };
}

/**
 * What running an operation needs besides gatewayDeps: a kept write rebuilds the
 * public pages that show what it changed, and files go through the uploads
 * bucket, opened only when an operation takes files.
 */
export function runDeps(): RunDeps {
  return {
    ...gatewayDeps(),
    revalidate: revalidateContent,
    bucket: {
      signUpload: (key, contentType, bytes) => uploadsBucket().signUpload(key, contentType, bytes),
      stat: (key) => uploadsBucket().stat(key),
    },
  };
}
