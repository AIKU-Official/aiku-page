import type { Metadata } from "next";

import { ClientConsent } from "@/components/auth/ClientConsent";
import { PageHero } from "@/components/layout/PageHero";
import { buttonClassName } from "@/components/ui/Button";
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
 * open it in the browser. A request the page cannot trust is shown as an error; any
 * other fault may be told to the app (RFC 6749 §4.1.2.1), but only when the visitor
 * goes there: anyone may register an app, so a link here must not send people on by itself.
 */
export default async function AuthorizePage({ searchParams }: PageProps<"/oauth/authorize">) {
  const params = await searchParams;
  const store = new OAuthRepository();
  const checked = await checkAuthorizeRequest(params, (id) => store.client(id), {
    origin: await currentOrigin(),
    mcpResource: mcpResource(),
  });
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
          ) : checked.kind === "redirect" ? (
            <div className="mx-auto grid w-full max-w-[520px] gap-4">
              <ErrorNotice>
                앱의 요청이 올바르지 않아 연결하지 못했습니다. 앱에서 연결을 다시 시작해 주세요.
              </ErrorNotice>
              <a href={checked.to} rel="noreferrer" className={buttonClassName()}>
                앱으로 돌아가기 ({new URL(checked.to).host || new URL(checked.to).protocol})
              </a>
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
