import type { Metadata } from "next";

import { Section } from "@/components/layout/Section";
import { PointsBoard } from "@/components/points/PointsBoard";
import { EmptyNotice } from "@/components/ui/EmptyNotice";
import { requireAdmin } from "@/lib/auth/session";
import { loadPoints, loadSeasons } from "@/lib/points/load";
import { periodsOf, periodToOpen } from "@/lib/points/period";
import { todayInKorea } from "@/lib/studio/timeline";

export const metadata: Metadata = {
  title: "활동 점수",
  description: "AIKU 활동 점수를 확인하고 주는 페이지입니다.",
};

/** Everyone's points of a period, for roots, 회장 and 부회장; it opens on today's. */
export default async function PointsPage({ searchParams }: PageProps<"/points">) {
  const { period: asked } = await searchParams;
  const key = typeof asked === "string" ? asked : undefined;
  await requireAdmin(key ? `/points?period=${encodeURIComponent(key)}` : "/points");

  const seasons = await loadSeasons();
  const today = todayInKorea();
  const periods = periodsOf(seasons);
  const period = periodToOpen(periods, today, key);
  const now = seasons
    .filter((season) => season.startsOn <= today)
    .sort((a, b) => b.startsOn.localeCompare(a.startsOn))[0];

  return (
    <Section className="pt-10 max-lg:pt-8 max-sm:pt-6">
      <div className="site-container">
        {period ? (
          <PointsBoard
            key={period.key}
            periods={periods}
            period={period}
            members={period.counts ? await loadPoints(period) : []}
            today={today}
            resetThrough={now?.counts ? now.name : null}
          />
        ) : (
          <EmptyNotice>아직 시즌이 없습니다.</EmptyNotice>
        )}
      </div>
    </Section>
  );
}
