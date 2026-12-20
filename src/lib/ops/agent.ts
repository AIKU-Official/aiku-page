import "server-only";

import { OpError } from "@aiku/core";
import { type AgentConnection, connectAgent, readAgentEnv } from "@aiku/core/postgres";

import { oauthStore } from "@/lib/oauth/store";

import type { GatewayDeps } from "./gateway";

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

/** The gateway's real dependencies: the OAuth tokens through service_role, operations as aiku_agent. */
export function gatewayDeps(): GatewayDeps {
  return {
    tokenActor: (accessHash) => oauthStore().tokenActor(accessHash),
    allowed: (actorId, capabilities) => agentConnection().allowed(actorId, capabilities),
    run: (actorId, op, args) => agentConnection().run(actorId, op, args),
  };
}
