import { registerClient } from "@/lib/oauth/endpoints";
import { corsPreflight, oauthResponse, serverError } from "@/lib/oauth/http";
import { oauthStore } from "@/lib/oauth/store";

/** RFC 7591 dynamic client registration, for MCP clients: public clients only. */
export async function POST(request: Request) {
  try {
    const body: unknown = await request.json().catch(() => null);
    return oauthResponse(await registerClient(body, oauthStore()));
  } catch (error) {
    return serverError("register", error);
  }
}

export const OPTIONS = corsPreflight;
