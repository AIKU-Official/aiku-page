"use client";

import clsx from "clsx";
import { useRouter } from "next/navigation";
import { useTransition, type ReactNode } from "react";

import { ColumnChart } from "@/components/ui/ColumnChart";
import { LineChart, LineKey } from "@/components/ui/LineChart";
import { StepButton } from "@/components/ui/StepButton";
import { formatPoints } from "@/lib/activity/calendar";
import {
  type Bucket,
  countBuckets,
  type OverviewStats,
  percent,
  pointBuckets,
  type Rate,
  rateTicks,
  type StatsMember,
} from "@/lib/manage/stats";
import type { Period } from "@/lib/points/period";

/**
 * AIKU's own colours. A generation keeps its one from one period to the next, and
 * three in a row differ: 7기 the deep green, 8기 the brand green, 9기 black.
 */
const TONES = ["text-ink", "text-brand-deep", "text-green-500"];
const toneOf = (generation: number) => TONES[generation % TONES.length];

const rateOf = (rates: Rate[], generation: number) =>
  rates.find((rate) => rate.generation === generation);

/** The period's figures as plots, under the overview's lines; "<" and ">" go to another period. */
export function OverviewCharts({
  periods,
  period,
  stats,
}: {
  /** Those that have begun, newest first. */
  periods: Period[];
  period: Period;
  stats: OverviewStats;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const place = periods.findIndex(({ key }) => key === period.key);
  const go = (to: number) =>
    start(() => router.replace(`/manage?period=${periods[to].key}`, { scroll: false }));

  const { members, months, programs } = stats;
  // Oldest first, as the members have it: those whom a session asked for, and those active now.
  const generations = [
    ...new Set([...stats.generations, ...members.map(({ generation }) => generation)]),
  ].sort((a, b) => a - b);
  const plotted = generations.map((generation) => ({
    generation,
    name: `${generation}기`,
    tone: toneOf(generation),
  }));

  const lines = plotted
    .filter(({ generation }) => stats.generations.includes(generation))
    .map(({ generation, name, tone }) => {
      const rates = months.map((month) => rateOf(month.rates, generation));
      return {
        name,
        tone,
        values: rates.map(percent),
        details: rates.map((rate) => (rate ? `${rate.attended} / ${rate.marked}` : null)),
      };
    });
  const columnsOf = (buckets: Bucket[], label = ({ name }: StatsMember) => name) =>
    buckets.map(({ members: people, ...bucket }) => ({
      ...bucket,
      parts: plotted.map(({ generation, name, tone }) => ({
        name,
        tone,
        people: people.filter((member) => member.generation === generation).map(label),
      })),
    }));

  return (
    <section aria-labelledby="overview-charts" className="mt-14 max-sm:mt-11" aria-busy={pending}>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-line pb-3.5">
        <h2 id="overview-charts" className="text-heading text-ink">
          현황
        </h2>
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-small text-body">
          {plotted.map(({ name, tone }) => (
            <li key={name} className="flex items-center gap-1.5">
              <LineKey tone={tone} />
              {name}
            </li>
          ))}
        </ul>
        <div className="ml-auto flex items-center gap-1 max-sm:ml-0 max-sm:w-full max-sm:justify-between">
          <StepButton
            to="previous"
            label="이전 기간"
            disabled={pending || place >= periods.length - 1}
            onClick={() => go(place + 1)}
          />
          <span className="text-small font-semibold text-ink tabular-nums">{period.label}</span>
          <StepButton
            to="next"
            label="다음 기간"
            disabled={pending || place <= 0}
            onClick={() => go(place - 1)}
          />
        </div>
      </div>

      <div
        className={clsx(
          "mt-8 grid grid-cols-6 gap-x-12 gap-y-12 transition-opacity max-lg:grid-cols-1 max-sm:gap-y-10",
          pending && "opacity-50",
        )}
      >
        <div className="col-span-3 min-w-0 max-lg:col-span-1">
          {months.length ? (
            <LineChart
              plain
              title="월별 출석률 (%)"
              unit="%"
              columns={months.map(({ month }) => ({
                key: month,
                label: `${Number(month.slice(5))}월`,
                name: `${month.slice(0, 4)}년 ${Number(month.slice(5))}월`,
              }))}
              lines={lines}
              ticks={rateTicks(lines.flatMap(({ values }) => values))}
            />
          ) : (
            <Empty title="월별 출석률">저장된 출석부가 없습니다.</Empty>
          )}
        </div>
        <div className="col-span-3 min-w-0 max-lg:col-span-1">
          {programs.length ? (
            <figure>
              <figcaption className="font-semibold text-ink">활동별 출석률</figcaption>
              <ul className="mt-6 grid gap-5">
                {programs.map(({ program, rates }) => (
                  <li
                    key={program}
                    className="grid grid-cols-[8rem_minmax(0,1fr)] items-center gap-x-4 max-sm:grid-cols-[7rem_minmax(0,1fr)]"
                  >
                    <span className="text-small text-body">{program}</span>
                    <span className="grid gap-1.5">
                      {rates.map((rate) => (
                        <RateBar key={rate.generation} rate={rate} />
                      ))}
                    </span>
                  </li>
                ))}
              </ul>
            </figure>
          ) : (
            <Empty title="활동별 출석률">저장된 출석부가 없습니다.</Empty>
          )}
        </div>
        <div className="col-span-2 min-w-0 max-lg:col-span-1">
          {stats.counts_points ? (
            <ColumnChart
              title="활동 점수 분포"
              axis="활동 점수"
              columns={columnsOf(
                pointBuckets(members, stats.threshold),
                ({ name, points }) => `${name} ${formatPoints(points ?? 0)}점`,
              ).map((column, index) => ({ ...column, alert: index === 0 }))}
            />
          ) : (
            <Empty title="활동 점수 분포">이 기간의 활동 점수는 미집계 중입니다.</Empty>
          )}
        </div>
        <div className="col-span-2 min-w-0 max-lg:col-span-1">
          {months.length ? (
            <ColumnChart
              title="무단결석 분포"
              axis="무단결석 횟수"
              columns={columnsOf(countBuckets(members, ({ absences }) => absences))}
            />
          ) : (
            <Empty title="무단결석 분포">저장된 출석부가 없습니다.</Empty>
          )}
        </div>
        <div className="col-span-2 min-w-0 max-lg:col-span-1">
          <ColumnChart
            title="발표 분포"
            axis="발표 횟수 (예정 포함)"
            columns={columnsOf(countBuckets(members, ({ talks }) => talks))}
          />
        </div>
      </div>
    </section>
  );
}

/** One generation's rate at one activity, its number and what it is made of beside the bar. */
function RateBar({ rate }: { rate: Rate }) {
  const value = percent(rate) ?? 0;
  return (
    <span className="grid grid-cols-[minmax(0,1fr)_6.5rem] items-center gap-3 text-label tabular-nums">
      <span className="h-2 overflow-hidden rounded-r bg-ink/6">
        <span
          className={clsx("block h-full rounded-r bg-current", toneOf(rate.generation))}
          style={{ width: `${value}%` }}
        />
      </span>
      <span className="text-muted">
        <span className="sr-only">{rate.generation}기 </span>
        <span className="font-semibold text-ink">{value}%</span> {rate.attended} / {rate.marked}
      </span>
    </span>
  );
}

const Empty = ({ title, children }: { title: string; children: ReactNode }) => (
  <figure>
    <figcaption className="font-semibold text-ink">{title}</figcaption>
    <p className="mt-6 flex h-44 items-center justify-center border-y border-soft-line text-small text-muted max-sm:h-24">
      {children}
    </p>
  </figure>
);
