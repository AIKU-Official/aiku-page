import type { Metadata } from "next";

import { PointsBoard } from "@/components/points/PointsBoard";
import { EmptyNotice } from "@/components/ui/EmptyNotice";
import { requireAdmin } from "@/lib/auth/session";
import { periodsOf, periodToOpen } from "@/lib/points/period";
import { PointsRepository } from "@/lib/points/repository";
import { pointsDay } from "@/lib/seasons/name";
import { SeasonRepository } from "@/lib/seasons/repository";
import { todayInKorea } from "@/lib/time/days";

export const metadata: Metadata = {
  title: "활동 점수",
  description: "AIKU 활동 점수를 확인하고 부여하는 페이지입니다.",
};

/** Everyone's points of a period, for roots, 회장 and 부회장; it opens on today's. */
export default async function PointsPage({ searchParams }: PageProps<"/manage/points">) {
  const { period: asked } = await searchParams;
  const key = typeof asked === "string" ? asked : undefined;
  await requireAdmin(key ? `/manage/points?period=${encodeURIComponent(key)}` : "/manage/points");

  const seasons = await new SeasonRepository().all();
  const today = todayInKorea();
  const periods = periodsOf(seasons);
  const period = periodToOpen(periods, today, key);
  const now = seasons
    .filter((season) => season.startsOn <= today)
    .sort((a, b) => b.startsOn.localeCompare(a.startsOn))[0];

  return (
    <div className="pb-24 max-sm:pb-14">
      {period ? (
        <PointsBoard
          key={period.key}
          periods={periods}
          period={period}
          members={period.counts ? await new PointsRepository().ofPeriod(period) : []}
          day={pointsDay(seasons, period.key, today)}
          resetThrough={now?.counts ? now.name : null}
        />
      ) : (
        <EmptyNotice>등록된 시즌이 없습니다.</EmptyNotice>
      )}
    </div>
  );
}
