import type { Metadata } from "next";

import { DeviceApproval } from "@/components/auth/DeviceApproval";
import { PageHero } from "@/components/layout/PageHero";
import { Section } from "@/components/layout/Section";
import { normalizeUserCode } from "@/lib/oauth/codes";

export const metadata: Metadata = {
  title: "터미널 연결",
  description: "AIKU CLI를 내 계정에 연결합니다.",
};

/** Where `aiku login` sends the person (RFC 8628's verification_uri), with ?code= when it can. */
export default async function CliPage({ searchParams }: PageProps<"/cli">) {
  const { code } = await searchParams;
  const initialCode = typeof code === "string" ? normalizeUserCode(code) : null;

  return (
    <>
      <PageHero
        eyebrow="CLI"
        title="터미널 연결"
        lead="AIKU CLI를 내 계정에 연결합니다. 터미널에 표시된 코드를 확인하고 연결하세요."
      />
      <Section>
        <div className="site-container">
          <DeviceApproval initialCode={initialCode} />
        </div>
      </Section>
    </>
  );
}
