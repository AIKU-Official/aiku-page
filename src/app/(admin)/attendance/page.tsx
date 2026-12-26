import type { Metadata } from "next";

import { AttendanceSheet } from "@/components/attendance/AttendanceSheet";
import { SheetPicker } from "@/components/attendance/SheetPicker";
import { Section } from "@/components/layout/Section";
import { EmptyNotice } from "@/components/ui/EmptyNotice";
import { Eyebrow } from "@/components/ui/Eyebrow";
import { formatDay } from "@/lib/activity/calendar";
import { loadDeductions, loadSheet, loadSheetSessions } from "@/lib/attendance/load";
import { sessionToOpen, upcomingOf } from "@/lib/attendance/sheet";
import { requireAdmin } from "@/lib/auth/session";
import { todayInKorea } from "@/lib/studio/timeline";

export const metadata: Metadata = {
  title: "출석부",
  description: "AIKU 활동의 출석을 확인하고 기록하는 페이지입니다.",
};

/** The roll of one session, for roots, 회장 and 부회장; it opens on today's. */
export default async function AttendancePage({ searchParams }: PageProps<"/attendance">) {
  const { session: asked } = await searchParams;
  const { memberId } = await requireAdmin(
    typeof asked === "string" ? `/attendance?session=${encodeURIComponent(asked)}` : "/attendance",
  );
  const [sessions, today] = [await loadSheetSessions(), todayInKorea()];
  const chosen = sessions.find((session) => session.id === asked) ?? sessionToOpen(sessions, today);
  const upcoming = upcomingOf(sessions, today);

  if (!chosen) {
    return (
      <Section>
        <div className="site-container">
          <EmptyNotice>아직 출석을 확인할 일정이 없습니다.</EmptyNotice>
        </div>
      </Section>
    );
  }
  const [sheet, deductions] = await Promise.all([
    loadSheet(memberId, chosen.id),
    loadDeductions(chosen),
  ]);

  return (
    <Section className="pt-10 pb-0 max-lg:pt-8 max-lg:pb-0 max-sm:pt-6 max-sm:pb-0">
      <div className="site-container">
        <div className="mb-10 flex items-end justify-between gap-8 max-lg:flex-col max-lg:items-stretch max-lg:gap-6 max-sm:mb-8">
          <div>
            <Eyebrow>출석부</Eyebrow>
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <h1 className="text-title leading-tight">{chosen.label}</h1>
              <span className="text-small text-muted tabular-nums">{formatDay(chosen.date)}</span>
            </div>
          </div>
          <SheetPicker
            sessions={sessions}
            chosen={chosen}
            upcoming={upcoming?.id === chosen.id ? undefined : upcoming}
          />
        </div>
        <AttendanceSheet
          key={chosen.id}
          initial={sheet}
          ahead={chosen.ahead}
          deductions={deductions}
        />
      </div>
    </Section>
  );
}
