import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { getPublicProfile } from "@/actions/profile";
import { BackLink } from "@/components/navigation/BackLink";
import { PrivateProfile } from "@/components/profile/PrivateProfile";
import { ProfileContent } from "@/components/profile/ProfileContent";
import { Section } from "@/components/ui/Section";
import { MemberRepository } from "@/lib/members/repository";

// Read afresh on every visit: a profile shows projects, papers and talks from many tables.
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: PageProps<"/members/[id]">): Promise<Metadata> {
  const id = (await params).id;
  const result = await getPublicProfile(id);
  return result.ok
    ? {
        title: result.data.subject.name,
        description:
          result.data.profile.headline || `AIKU ${result.data.subject.generation} 학회원`,
        alternates: { canonical: `/members/${id}` },
      }
    : { title: "프로필" };
}

/**
 * A member's profile on its own page: where phones open a member card, and the
 * panel's expand control leads. A private profile shows only to admins, who
 * load it in the browser; the page as it is sent never contains it.
 */
export default async function MemberProfilePage({ params }: PageProps<"/members/[id]">) {
  const { id } = await params;
  const result = await getPublicProfile(id);
  if (!result.ok && !(await new MemberRepository().exists(id))) notFound();

  return (
    <Section className="pt-8 max-lg:pt-8 max-sm:pt-5">
      <div className="site-container">
        <BackLink fallback={{ href: "/members", label: "Members" }} />
        <div className="mt-6 max-sm:mt-5">
          {result.ok ? (
            <ProfileContent {...result.data} as="h1" />
          ) : (
            <PrivateProfile memberId={id} />
          )}
        </div>
      </div>
    </Section>
  );
}
