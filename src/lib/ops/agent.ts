import "server-only";

import { catalog, OpError, toOpError } from "@aiku/core";
import { type AgentConnection, connectAgent, readAgentEnv } from "@aiku/core/postgres";

import { revalidateContent } from "@/lib/cache/content-paths";
import { MemberRepository } from "@/lib/members/repository";
import { rosterGradeLabel } from "@/lib/members/grades";
import { OAuthRepository } from "@/lib/oauth/repository";
import { ActionError } from "@/lib/result";
import { uploadsBucket } from "@/lib/storage/server";

import {
  type ActorProfile,
  executeOperation,
  executeSteps,
  type GatewayDeps,
  type RunDeps,
} from "./gateway";
import type { OperationName } from "./names";
import { plainRefusal } from "./plain";
import type { Step, StepsAnswer } from "./steps";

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
  return refusing(executeOperation(actorId, operation(name), args, runDeps()));
}

/** An editor's save: its operations as one change (executeSteps), as the signed-in member. */
export async function runOperations(
  actorId: string,
  steps: readonly Step[],
  accepted: readonly string[],
): Promise<StepsAnswer> {
  const ops = steps.map(({ name, args }) => ({ op: operation(name), args }));
  return refusing(executeSteps(actorId, ops, accepted, runDeps()));
}

const operation = (name: OperationName) => {
  const op = catalog.find((entry) => entry.name === name);
  if (!op) throw new Error(`no operation ${name}`);
  return op;
};

/** The database's refusal as a message for whoever asked; anything else stays an error. */
async function refusing<T>(running: Promise<T>): Promise<T> {
  try {
    return await running;
  } catch (error) {
    const refusal = toOpError(error);
    if (refusal.code === "OPS_UNAVAILABLE") throw error;
    throw new ActionError(plainRefusal(refusal.message));
  }
}

/** The capabilities ("sessions:write") among the catalog's that a member holds now. */
export async function memberRights(memberId: string): Promise<string[]> {
  const all = [...new Set(catalog.map((op) => op.capability))];
  const allowed = await agentConnection().allowed(memberId, all);
  return all.filter((capability) => allowed[capability] === true);
}

/** The member's grade and their titles in the generation in office, read through service_role. */
async function actorProfile(memberId: string): Promise<ActorProfile> {
  const { grade, titles } = await new MemberRepository().standing(memberId);
  return { grade, gradeLabel: rosterGradeLabel(grade), positions: titles };
}

/** The gateway's real dependencies: the OAuth tokens through service_role, operations as aiku_agent. */
export function gatewayDeps(): GatewayDeps {
  return {
    tokenActor: (accessHash) => new OAuthRepository().tokenActor(accessHash),
    allowed: (actorId, capabilities) => agentConnection().allowed(actorId, capabilities),
    run: (actorId, op, args) => agentConnection().run(actorId, op, args),
    runSteps: (actorId, steps, accepted) => agentConnection().runSteps(actorId, steps, accepted),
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
