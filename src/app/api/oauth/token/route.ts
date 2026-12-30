import { tokenGrant } from "@/lib/oauth/endpoints";
import {
  corsPreflight,
  oauthResponse,
  readParams,
  requestOrigin,
  serverError,
} from "@/lib/oauth/http";
import { mcpResource } from "@/lib/oauth/settings";
import { OAuthRepository } from "@/lib/oauth/repository";

/** The token endpoint: authorization_code (PKCE), the device grant and refresh_token. */
export async function POST(request: Request) {
  try {
    const reply = await tokenGrant(
      await readParams(request),
      { origin: requestOrigin(request), mcpResource: mcpResource() },
      new OAuthRepository(),
    );
    return oauthResponse(reply);
  } catch (error) {
    return serverError("token", error);
  }
}

export const OPTIONS = corsPreflight;
