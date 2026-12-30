import type { Metadata } from "next";

import { AttendanceSheet } from "@/components/attendance/AttendanceSheet";
import { SheetPicker } from "@/components/attendance/SheetPicker";
import { ManageHead } from "@/components/manage/ManageHead";
import { EmptyNotice } from "@/components/ui/EmptyNotice";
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
export default async function AttendancePage({ searchParams }: PageProps<"/manage/attendance">) {
  const { session: asked } = await searchParams;
  const { memberId } = await requireAdmin(
    typeof asked === "string"
      ? `/manage/attendance?session=${encodeURIComponent(asked)}`
      : "/manage/attendance",
  );
  const [sessions, today] = [await loadSheetSessions(), todayInKorea()];
  const chosen = sessions.find((session) => session.id === asked) ?? sessionToOpen(sessions, today);
  const upcoming = upcomingOf(sessions, today);

  if (!chosen) {
    return (
      <div className="pb-24 max-sm:pb-14">
        <EmptyNotice>출석을 확인할 일정이 없습니다.</EmptyNotice>
      </div>
    );
  }
  const [sheet, deductions] = await Promise.all([
    loadSheet(memberId, chosen.id),
    loadDeductions(chosen),
  ]);

  return (
    <div className="pb-24 max-sm:pb-14">
      <ManageHead
        eyebrow="출석부"
        title={chosen.label}
        beside={
          <span className="self-end pb-1 text-small text-muted tabular-nums">
            {formatDay(chosen.date)}
          </span>
        }
        aside={
          <SheetPicker
            sessions={sessions}
            chosen={chosen}
            today={today}
            upcoming={upcoming?.id === chosen.id ? undefined : upcoming}
          />
        }
      />
      <AttendanceSheet
        key={chosen.id}
        initial={sheet}
        ahead={chosen.ahead}
        deductions={deductions}
      />
    </div>
  );
}
