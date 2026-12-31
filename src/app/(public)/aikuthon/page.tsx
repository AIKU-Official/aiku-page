import type { Metadata } from "next";
import { Fragment } from "react";

import { AikuthonCard } from "@/components/aikuthon/AikuthonCard";
import { AikuthonNoticeCard } from "@/components/aikuthon/AikuthonNoticeCard";
import { ManageAikuthon } from "@/components/aikuthon/ManageAikuthon";
import { PageHero } from "@/components/layout/PageHero";
import { EmptyNotice } from "@/components/ui/EmptyNotice";
import { Section } from "@/components/ui/Section";
import { AikuthonRepository } from "@/lib/aikuthons/repository";

export const metadata: Metadata = {
  title: "AIKUTHON",
  description: "AIKU 자체 데이터톤, AIKUTHON의 역대 대회를 소개합니다.",
  alternates: { canonical: "/aikuthon" },
};

// Refreshed hourly; the history changes a few times a year.
export const revalidate = 3600;

export default async function AikuthonPage() {
  const repository = new AikuthonRepository();
  const [events, notice] = await Promise.all([repository.all(), repository.notice()]);

  return (
    <>
      <PageHero
        eyebrow="AIKUTHON"
        title="AIKU 자체 데이터톤"
        lead="학회원들이 DeepIntoDeep, Momentum, Seminar와 Project에서 배운 딥러닝을 직접 풀어보는 대회입니다. 운영진이 문제와 데이터셋을 만들고, 팀마다 하룻밤 동안 모델을 만들어 결과를 발표합니다."
      />

      <Section>
        <div className="site-container">
          {events.length ? null : (
            <div className="grid justify-items-end gap-4">
              <div className="w-full">
                <EmptyNotice>등록된 대회가 없습니다.</EmptyNotice>
              </div>
              <ManageAikuthon />
            </div>
          )}
          <div className="grid gap-5 max-sm:gap-3">
            {/* A coming contest first, while it is announced. */}
            <AikuthonNoticeCard notice={notice} />
            {events.map((event, index) => {
              const year = event.startsOn.slice(0, 4);
              const startsYear = year !== events[index - 1]?.startsOn.slice(0, 4);
              return (
                <Fragment key={event.id}>
                  {startsYear ? (
                    <div className="flex items-center justify-between border-b border-line pb-3 not-first:mt-10 max-sm:not-first:mt-7">
                      <h2 className="text-heading">{year}</h2>
                      {index === 0 ? <ManageAikuthon /> : null}
                    </div>
                  ) : null}
                  <AikuthonCard event={event} linked />
                </Fragment>
              );
            })}
          </div>
        </div>
      </Section>
    </>
  );
}
