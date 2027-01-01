"use client";

import clsx from "clsx";

import { SiteNavLink } from "@/components/navigation/SiteNavLink";
import { handoverCountdown } from "@/lib/manage/countdown";
import type { Officers } from "@/lib/members/org-chart";
import { HANDOVER_DAYS, RECRUITING_DAYS } from "@/lib/recruitment/official-days";
import { formatDay } from "@/lib/time/days";
import { useToday } from "@/lib/time/use-today";

/**
 * How long until the rights pass to the next generation, in the middle of the page: the days
 * left, and under them how far today is between the start of the shared rights and the
 * handover. Both days follow the recruiting round, which is where they are changed.
 */
export function HandoverCountdown({ next, className }: { next: Officers; className?: string }) {
  const count = handoverCountdown(next, useToday());
  const passed = `${(count?.passed ?? 0) * 100}%`;
  return (
    <section
      aria-label="권한 전환 일정"
      className={clsx("mx-auto grid max-w-lg justify-items-center text-center", className)}
    >
      <p className="text-small font-semibold text-muted">
        {count
          ? `${next.generation}기 ${count.to === "handover_day" ? "권한 전환" : "공동 권한 시작"}까지`
          : `${next.generation}기 권한 전환`}
      </p>
      <p
        className={clsx(
          "mt-1 tabular-nums",
          count ? "text-display text-ink" : "text-title text-muted",
        )}
      >
        {count ? (count.days ? `D-${count.days}` : "D-Day") : "미정"}
      </p>

      <div aria-hidden="true" className="relative mt-6 h-1.5 w-full rounded-full bg-line">
        <div
          style={{ width: passed }}
          className="h-full rounded-full bg-linear-to-r from-green-300 to-green-500"
        />
        {count ? (
          <span
            style={{ left: passed }}
            className="absolute top-1/2 size-4 -translate-1/2 rounded-full border-[3px] border-green-500 bg-surface"
          />
        ) : null}
      </div>
      <dl className="mt-4 flex w-full justify-between gap-4 tabular-nums">
        <Day
          name={HANDOVER_DAYS.shared_rights_day}
          day={next.sharedRightsDay}
          className="text-left"
        />
        <Day name={HANDOVER_DAYS.handover_day} day={next.handoverDay} className="text-right" />
      </dl>

      <p className={clsx("mt-5 text-small text-pretty", count ? "text-muted" : "text-danger")}>
        {count ? (
          <>
            두 날짜는 <RecruitingLink />의 {RECRUITING_DAYS.recruiting_start_day}과{" "}
            {RECRUITING_DAYS.recruiting_final_day}에 따라 자동으로 정해집니다.
          </>
        ) : (
          <>
            {RECRUITING_DAYS.recruiting_final_day}이 지정되지 않아 권한이 전환되지 않습니다.{" "}
            <RecruitingLink />
          </>
        )}
      </p>
    </section>
  );
}

const Day = ({ name, day, className }: { name: string; day: string | null; className: string }) => (
  <div className={className}>
    <dt className="text-label text-muted">{name}</dt>
    <dd className="mt-0.5 font-semibold text-ink">{day ? formatDay(day) : "미정"}</dd>
  </div>
);

/** To the page where the two days come from. */
export const RecruitingLink = () => (
  <SiteNavLink
    href="/recruiting"
    prefetch={false}
    className="font-semibold text-green-800 underline-offset-4 hover:underline"
  >
    리크루팅 일정
  </SiteNavLink>
);
