import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { AikuthonCard } from "@/components/aikuthon/AikuthonCard";
import { AikuthonNoticeCard } from "@/components/aikuthon/AikuthonNoticeCard";
import { BackLink } from "@/components/navigation/BackLink";
import { Section } from "@/components/ui/Section";
import { aikuthonPath } from "@/lib/aikuthons/anchor";
import { AikuthonRepository } from "@/lib/aikuthons/repository";

// Refreshed on demand after edits; hourly as a safety net.
export const revalidate = 3600;

export async function generateMetadata({
  params,
}: PageProps<"/aikuthon/[slug]">): Promise<Metadata> {
  const event = await new AikuthonRepository().find((await params).slug);
  if (!event) return { title: "AIKUTHON" };
  return {
    title: event.name,
    description: event.taskTitle
      ? `${event.name}: ${event.taskTitle}`
      : `AIKU 자체 데이터톤, ${event.name}입니다.`,
    alternates: { canonical: aikuthonPath(event) },
  };
}

/**
 * One AIKUTHON on its own page, where its card's name leads and where the
 * announcement of a coming contest points: while it is announced, the same
 * card as on the home page (without a button back here), then the contest's
 * card as on /aikuthon.
 */
export default async function AikuthonEventPage({ params }: PageProps<"/aikuthon/[slug]">) {
  const notice = await new AikuthonRepository().findNotice((await params).slug);
  if (!notice) notFound();

  return (
    <Section className="pt-8 max-lg:pt-8 max-sm:pt-5">
      <div className="site-container">
        <BackLink fallback={{ href: "/aikuthon", label: "AIKUTHON" }} />
        <div className="mt-6 grid gap-5 max-sm:mt-5 max-sm:gap-3">
          <AikuthonNoticeCard notice={notice} onOwnPage />
          <AikuthonCard event={notice.events[0]} />
        </div>
      </div>
    </Section>
  );
}
