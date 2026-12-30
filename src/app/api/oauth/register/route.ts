import { registerClient } from "@/lib/oauth/endpoints";
import { corsPreflight, oauthResponse, serverError } from "@/lib/oauth/http";
import { OAuthRepository } from "@/lib/oauth/repository";

/** RFC 7591 dynamic client registration, for MCP clients: public clients only. */
export async function POST(request: Request) {
  try {
    const body: unknown = await request.json().catch(() => null);
    return oauthResponse(await registerClient(body, new OAuthRepository()));
  } catch (error) {
    return serverError("register", error);
  }
}

export const OPTIONS = corsPreflight;
