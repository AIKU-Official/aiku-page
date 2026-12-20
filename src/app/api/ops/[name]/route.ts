import { requestOrigin } from "@/lib/oauth/http";
import { mcpResource } from "@/lib/oauth/settings";
import { gatewayDeps } from "@/lib/ops/agent";
import { runResponse } from "@/lib/ops/gateway";

/** Runs one operation ("members.find") for the token's member; the body is its arguments. */
export async function POST(request: Request, context: RouteContext<"/api/ops/[name]">) {
  const { name } = await context.params;
  return runResponse(
    request,
    name,
    { origin: requestOrigin(request), mcpResource: mcpResource() },
    gatewayDeps(),
  );
}
