"use client";

import clsx from "clsx";

import { SiteNavLink } from "@/components/navigation/SiteNavLink";
import { TRANSITION_DAYS, transitionCountdown, type TransitionDays } from "@/lib/manage/countdown";
import { HANDOVER_DAYS, RECRUITING_DAYS } from "@/lib/recruitment/official-days";
import { formatDay } from "@/lib/time/days";
import { useToday } from "@/lib/time/use-today";

/**
 * How long until the next of the days a change of generations goes by, in the middle of the
 * page: the days left, and under them the days themselves on one line, with how far it is.
 * They follow the recruiting round and the OT, which is where they are changed.
 */
export function TransitionCountdown({
  generation,
  days,
  className,
}: {
  generation: number;
  days: TransitionDays;
  className?: string;
}) {
  const count = transitionCountdown(days, useToday());
  const passed = `${(count?.passed ?? 0) * 100}%`;
  return (
    <section
      aria-label="기수 전환 일정"
      className={clsx("mx-auto grid max-w-lg justify-items-center text-center", className)}
    >
      <p className="text-small font-semibold text-muted">
        {count?.to ? `${generation}기 ${HANDOVER_DAYS[count.to]}까지` : `${generation}기 전환`}
      </p>
      <p
        className={clsx(
          "mt-1 tabular-nums",
          count?.to ? "text-display text-ink" : "text-title",
          count ? "text-ink" : "text-muted",
        )}
      >
        {!count ? "미정" : !count.to ? "완료" : count.days ? `D-${count.days}` : "D-Day"}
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
      <dl className="mt-4 grid w-full grid-cols-3 gap-2 tabular-nums">
        {TRANSITION_DAYS.map((code) => (
          <div key={code} className="text-center first:text-left last:text-right">
            <dt className="text-label text-muted">{HANDOVER_DAYS[code]}</dt>
            <dd className="mt-0.5 text-small font-semibold text-ink">
              {days[code] ? formatDay(days[code]) : "미정"}
            </dd>
          </div>
        ))}
      </dl>

      <p className={clsx("mt-5 text-small text-pretty", count ? "text-muted" : "text-danger")}>
        {count ? (
          <>
            <RecruitingLink />과 OT 날짜에 따라 자동으로 정해집니다.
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
