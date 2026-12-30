import { revokeToken } from "@/lib/oauth/endpoints";
import { corsPreflight, oauthResponse, readParams, serverError } from "@/lib/oauth/http";
import { OAuthRepository } from "@/lib/oauth/repository";

/** RFC 7009: `aiku logout` ends its sign-in here. Answers 200 whatever the token. */
export async function POST(request: Request) {
  try {
    return oauthResponse(await revokeToken(await readParams(request), new OAuthRepository()));
  } catch (error) {
    return serverError("revoke", error);
  }
}

export const OPTIONS = corsPreflight;
