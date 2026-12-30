import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { ClientConsent } from "@/components/auth/ClientConsent";
import { PageHero } from "@/components/layout/PageHero";
import { ErrorNotice } from "@/components/ui/ErrorNotice";
import { Section } from "@/components/ui/Section";
import { checkAuthorizeRequest } from "@/lib/oauth/authorize";
import { redirectWith } from "@/lib/oauth/redirect";
import { OAuthRepository } from "@/lib/oauth/repository";
import { currentOrigin, mcpResource } from "@/lib/oauth/settings";

export const metadata: Metadata = {
  title: "앱 연결",
  description: "다른 앱이 AIKU 계정으로 작업하도록 허용합니다.",
};

/**
 * The authorization endpoint (code grant with PKCE): MCP clients such as Claude
 * open it in the browser. A request the page cannot trust is shown as an error
 * and sends nobody away; other faults go back to the app (RFC 6749 §4.1.2.1).
 */
export default async function AuthorizePage({ searchParams }: PageProps<"/oauth/authorize">) {
  const params = await searchParams;
  const store = new OAuthRepository();
  const checked = await checkAuthorizeRequest(params, (id) => store.client(id), {
    origin: await currentOrigin(),
    mcpResource: mcpResource(),
  });
  if (checked.kind === "redirect") redirect(checked.to);

  const flat = Object.fromEntries(
    Object.entries(params).filter(
      (entry): entry is [string, string] => typeof entry[1] === "string",
    ),
  );
  const returnPath = `/oauth/authorize?${new URLSearchParams(flat)}`;

  return (
    <>
      <PageHero
        eyebrow="Login"
        title="앱 연결"
        lead="다른 앱이 내 AIKU 계정으로 작업하도록 허용합니다. 허용한 앱은 내 권한 안에서만 작업합니다."
      />
      <Section>
        <div className="site-container">
          {checked.kind === "error" ? (
            <div className="mx-auto w-full max-w-[520px]">
              <ErrorNotice>{checked.message}</ErrorNotice>
            </div>
          ) : (
            <ClientConsent
              clientName={checked.request.clientName}
              redirectHost={new URL(checked.request.redirectUri).host}
              params={flat}
              denyUrl={redirectWith(checked.request.redirectUri, {
                error: "access_denied",
                state: checked.request.state ?? undefined,
              })}
              returnPath={returnPath}
            />
          )}
        </div>
      </Section>
    </>
  );
}
