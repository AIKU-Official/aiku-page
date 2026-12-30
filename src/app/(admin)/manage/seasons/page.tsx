import type { Metadata } from "next";

import { SeasonList } from "@/components/manage/SeasonList";
import { requireAdmin } from "@/lib/auth/session";
import { loadSeasons } from "@/lib/points/load";
import { newestFirst } from "@/lib/seasons/name";
import { todayInKorea } from "@/lib/studio/timeline";

export const metadata: Metadata = {
  title: "시즌 관리",
  description: "AIKU 시즌을 관리하는 페이지입니다.",
};

export default async function ManageSeasonsPage() {
  await requireAdmin("/manage/seasons");
  const seasons = await loadSeasons();
  return (
    <div className="pb-24 max-sm:pb-14">
      <SeasonList seasons={seasons.sort(newestFirst)} today={todayInKorea()} />
    </div>
  );
}
