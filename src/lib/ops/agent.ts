import "server-only";

import { catalog, OpError, toOpError } from "@aiku/core";
import { type AgentConnection, connectAgent, readAgentEnv } from "@aiku/core/postgres";

import { ActionError } from "@/lib/actions/admin-action";
import { revalidateContent } from "@/lib/cache/content-paths";
import { currentTitles, POSITION_SELECT } from "@/lib/members/positions";
import { oauthStore } from "@/lib/oauth/store";
import { uploadsBucket } from "@/lib/storage/server";
import { createAdminClient } from "@/lib/supabase/admin-client";
import { MEMBER_GRADE_LABELS, type MemberGrade } from "@/lib/types";

import { type ActorProfile, executeOperation, type GatewayDeps, type RunDeps } from "./gateway";
import type { OperationName } from "./names";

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

/**
 * One catalog operation for a page of the site, as the signed-in member: the same
 * function, permission check and history entry as the aiku command's. The
 * database's refusal becomes a message for whoever asked.
 */
export async function runOperation(
  actorId: string,
  name: OperationName,
  args: Record<string, unknown>,
): Promise<unknown> {
  const op = catalog.find((entry) => entry.name === name);
  if (!op) throw new Error(`no operation ${name}`);
  try {
    return await executeOperation(actorId, op, args, runDeps());
  } catch (error) {
    const refusal = toOpError(error);
    if (refusal.code === "OPS_UNAVAILABLE") throw error;
    throw new ActionError(refusal.message);
  }
}

/** The capabilities ("sessions:write") among the catalog's that a member holds now. */
export async function memberRights(memberId: string): Promise<string[]> {
  const all = [...new Set(catalog.map((op) => op.capability))];
  const allowed = await agentConnection().allowed(memberId, all);
  return all.filter((capability) => allowed[capability] === true);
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
