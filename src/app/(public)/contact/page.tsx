import type { Metadata } from "next";

import { PageHero } from "@/components/layout/PageHero";
import { Section, SectionHead } from "@/components/layout/Section";
import { RecruitmentCard } from "@/components/recruitment/RecruitmentCard";
import { ArrowUpRightIcon } from "@/components/ui/icons";
import { getRecruitment } from "@/lib/data/public";
import { contactChannels } from "@/lib/site";

export const metadata: Metadata = {
  title: "Contact",
  description: "AIKU 모집 안내와 공식 채널을 확인하세요.",
};

// Refreshed on demand after admin edits; hourly as a safety net.
export const revalidate = 3600;

export default async function ContactPage() {
  const recruitment = await getRecruitment();

  return (
    <>
      <PageHero
        eyebrow="Contact"
        title="AIKU Contact"
        lead="모집 안내, 공식 채널, 문의 메일을 한곳에서 확인할 수 있습니다."
      />

      <Section>
        <div className="site-container">
          <RecruitmentCard notice={recruitment} className="reveal" />
        </div>
      </Section>

      <Section className="pt-0 max-lg:pt-0">
        <div className="site-container">
          <SectionHead eyebrow="Channels" title="공식 채널" />
          <ul className="reveal divide-y divide-soft-line overflow-hidden card">
            {contactChannels.map((channel) => (
              <li key={channel.label}>
                <a
                  href={channel.href}
                  {...(channel.href.startsWith("mailto:")
                    ? {}
                    : { target: "_blank", rel: "noreferrer" })}
                  className="group grid grid-cols-[140px_minmax(0,0.9fr)_minmax(0,1fr)_20px] items-center gap-6 px-7 py-5 transition-colors hover:bg-surface-soft max-sm:grid-cols-[minmax(0,1fr)_20px] max-sm:gap-x-3 max-sm:gap-y-0.5 max-sm:px-4 max-sm:py-3.5"
                >
                  <span className="text-eyebrow text-green-700 uppercase max-sm:col-span-2">
                    {channel.label}
                  </span>
                  <strong className="font-semibold wrap-anywhere text-ink">{channel.name}</strong>
                  <span className="text-muted max-sm:order-last max-sm:col-span-2">
                    {channel.description}
                  </span>
                  <ArrowUpRightIcon className="size-5 text-line-strong transition-[color,translate] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-green-700" />
                </a>
              </li>
            ))}
          </ul>
        </div>
      </Section>
    </>
  );
}
