import { authorizationServerMetadata } from "@/lib/oauth/endpoints";
import { corsPreflight, oauthResponse, requestOrigin } from "@/lib/oauth/http";

/** RFC 8414: what the CLI and MCP clients read to find the sign-in endpoints. */
export function GET(request: Request) {
  return oauthResponse({ status: 200, body: authorizationServerMetadata(requestOrigin(request)) });
}

export const OPTIONS = corsPreflight;
