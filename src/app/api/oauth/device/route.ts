import { deviceAuthorization } from "@/lib/oauth/endpoints";
import {
  corsPreflight,
  oauthResponse,
  readParams,
  requestOrigin,
  serverError,
} from "@/lib/oauth/http";
import { mcpResource } from "@/lib/oauth/settings";
import { OAuthBusyError } from "@/lib/oauth/store";
import { OAuthRepository } from "@/lib/oauth/repository";

/**
 * RFC 8628 device authorization, for the aiku command: a device code to poll
 * the token endpoint with, and the user code the person enters on /cli.
 */
export async function POST(request: Request) {
  try {
    const reply = await deviceAuthorization(
      await readParams(request),
      {
        origin: requestOrigin(request),
        mcpResource: mcpResource(),
        userAgent: request.headers.get("user-agent"),
      },
      new OAuthRepository(),
    );
    return oauthResponse(reply);
  } catch (error) {
    if (error instanceof OAuthBusyError) {
      return oauthResponse({ status: 503, body: { error: "temporarily_unavailable" } });
    }
    return serverError("device", error);
  }
}

export const OPTIONS = corsPreflight;
