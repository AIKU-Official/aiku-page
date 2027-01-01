import type { Metadata } from "next";

import { MeetingTimes } from "@/components/manage/MeetingTimes";
import { SeasonList } from "@/components/manage/SeasonList";
import { requireAdmin } from "@/lib/auth/session";
import { newestFirst } from "@/lib/seasons/name";
import { SeasonRepository } from "@/lib/seasons/repository";
import { MeetingRepository } from "@/lib/studio/meeting-repository";
import { todayInKorea } from "@/lib/time/days";

export const metadata: Metadata = {
  title: "시즌 관리",
  description: "AIKU 시즌을 관리하는 페이지입니다.",
};

export default async function ManageSeasonsPage() {
  await requireAdmin("/manage/seasons");
  const [seasons, meetings] = await Promise.all([
    new SeasonRepository().all(),
    new MeetingRepository().all(),
  ]);
  return (
    <div className="pb-24 max-sm:pb-14">
      <SeasonList seasons={seasons.sort(newestFirst)} today={todayInKorea()} />
      <MeetingTimes meetings={meetings} />
    </div>
  );
}
