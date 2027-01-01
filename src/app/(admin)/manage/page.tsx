import type { Metadata } from "next";

import { Overview } from "@/components/manage/Overview";
import { OverviewCharts } from "@/components/manage/OverviewCharts";
import { OrgChart } from "@/components/members/OrgChart";
import { AttendanceRepository } from "@/lib/attendance/repository";
import { upcomingOf } from "@/lib/attendance/sheet";
import { requireAdmin } from "@/lib/auth/session";
import { ManageOperations } from "@/lib/manage/operations";
import { MemberRepository } from "@/lib/members/repository";
import { periodsOf, periodToOpen } from "@/lib/points/period";
import { PointsRepository } from "@/lib/points/repository";
import { SeasonRepository } from "@/lib/seasons/repository";
import { todayInKorea } from "@/lib/time/days";

export const metadata: Metadata = {
  title: "운영자",
  description: "AIKU 운영자를 위한 페이지입니다.",
};

/** What needs the officers now, each part leading to its own page. */
export default async function ManagePage({ searchParams }: PageProps<"/manage">) {
  const { memberId } = await requireAdmin("/manage");
  const { period: asked } = await searchParams;
  const today = todayInKorea();
  const operations = new ManageOperations(memberId);
  const [sessions, seasons, roster, signups, office, transition, access] = await Promise.all([
    new AttendanceRepository().sessions(),
    new SeasonRepository().all(),
    new MemberRepository().roster(),
    operations.signups(),
    operations.inOffice(),
    operations.transition(),
    operations.access(),
  ]);
  const periods = periodsOf(seasons).filter(({ startsOn }) => startsOn <= today);
  const period = periodToOpen(periods, today);
  // The plots open on the latest period with a sheet taken: a new one starts empty.
  const taken = new Set(sessions.flatMap((session) => (session.taken ? [session.season] : [])));
  const plotted =
    periods.find(({ key }) => key === asked) ??
    periods.find(({ label }) => label.split(" · ").some((season) => taken.has(season))) ??
    period;
  const season = plotted
    ? seasons.find(({ name }) => plotted.label.split(" · ").includes(name))
    : undefined;
  const stats = season ? await operations.overview(season.name) : null;
  const points = period?.counts ? await new PointsRepository().ofPeriod(period) : null;

  return (
    <div className="pb-24 max-sm:pb-14">
      <OrgChart officers={office} me={memberId} className="mb-14 max-sm:mb-11" />
      <Overview
        today={today}
        next={upcomingOf(sessions, today) ?? null}
        period={period?.label ?? ""}
        atRisk={points?.filter((member) => member.points.atRisk) ?? null}
        members={roster.members}
        signups={signups.length}
        access={access}
        transition={transition}
        season={
          seasons.find(({ startsOn, endsOn }) => startsOn <= today && today <= endsOn) ?? null
        }
        nextSeason={
          seasons
            .filter(({ startsOn }) => startsOn > today)
            .sort((a, b) => a.startsOn.localeCompare(b.startsOn))[0] ?? null
        }
      />
      {stats && plotted ? (
        <OverviewCharts periods={periods} period={plotted} stats={stats} />
      ) : null}
    </div>
  );
}
