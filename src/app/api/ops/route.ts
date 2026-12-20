import { requestOrigin } from "@/lib/oauth/http";
import { mcpResource } from "@/lib/oauth/settings";
import { gatewayDeps } from "@/lib/ops/agent";
import { catalogResponse } from "@/lib/ops/gateway";

/**
 * The operations a signed-in client may call, with whether its member may run
 * each now; the aiku command and the MCP server build their commands and
 * tools from it. Needs a Bearer token from aiku.kr's OAuth server.
 */
export function GET(request: Request) {
  return catalogResponse(
    request,
    { origin: requestOrigin(request), mcpResource: mcpResource() },
    gatewayDeps(),
  );
}
