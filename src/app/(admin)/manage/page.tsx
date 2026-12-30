import type { Metadata } from "next";

import { ManageHead } from "@/components/manage/ManageHead";
import { Overview } from "@/components/manage/Overview";
import { OverviewCharts } from "@/components/manage/OverviewCharts";
import { OrgChart } from "@/components/members/OrgChart";
import { loadSheetSessions } from "@/lib/attendance/load";
import { upcomingOf } from "@/lib/attendance/sheet";
import { requireAdmin } from "@/lib/auth/session";
import { loadOfficers, loadOverviewStats, loadRoster, loadSignups } from "@/lib/manage/load";
import { loadPoints, loadSeasons } from "@/lib/points/load";
import { periodsOf, periodToOpen } from "@/lib/points/period";
import { todayInKorea } from "@/lib/studio/timeline";

export const metadata: Metadata = {
  title: "운영자",
  description: "AIKU를 운영하는 회장단의 페이지입니다.",
};

/** What needs the officers now, each part leading to its own page. */
export default async function ManagePage({ searchParams }: PageProps<"/manage">) {
  const { memberId } = await requireAdmin("/manage");
  const { period: asked } = await searchParams;
  const today = todayInKorea();
  const [sessions, seasons, roster, signups, officers] = await Promise.all([
    loadSheetSessions(),
    loadSeasons(),
    loadRoster(),
    loadSignups(memberId),
    loadOfficers(memberId),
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
  const stats = season ? await loadOverviewStats(memberId, season.name) : null;
  const points = period?.counts ? await loadPoints(period) : null;

  return (
    <div className="pb-24 max-sm:pb-14">
      <ManageHead title="개요" />
      <Overview
        today={today}
        next={upcomingOf(sessions, today) ?? null}
        period={period?.label ?? ""}
        atRisk={points?.filter((member) => member.points.atRisk) ?? null}
        members={roster.members}
        signups={signups.length}
        season={
          seasons.find(({ startsOn, endsOn }) => startsOn <= today && today <= endsOn) ?? null
        }
        nextSeason={
          seasons
            .filter(({ startsOn }) => startsOn > today)
            .sort((a, b) => a.startsOn.localeCompare(b.startsOn))[0] ?? null
        }
      />
      <OrgChart officers={officers} me={memberId} className="mt-14 max-sm:mt-11" />
      {stats && plotted ? (
        <OverviewCharts periods={periods} period={plotted} stats={stats} />
      ) : null}
    </div>
  );
}
