"use client";

import clsx from "clsx";
import Link from "next/link";
import { useEffect, useRef } from "react";

import { getStudioHome } from "@/actions/studio";
import { ArrowRightIcon } from "@/components/ui/icons";
import { hashForFilter } from "@/lib/projects/filter";
import { dashboardLabel, programHref, PROGRAMS } from "@/lib/studio/programs";
import type { StudioHome as StudioHomeData } from "@/lib/studio/types";
import { formatDay } from "@/lib/time/days";
import { useToday } from "@/lib/time/use-today";

import { StudioGate } from "./StudioGate";
import { StudioTimeline } from "./StudioTimeline";
import { TodoList } from "./TodoList";

/**
 * The first page of AIKU Studio: what the member has to do, what is coming up, and a card to each
 * program and to Projects. Only members with 일반 or above get past the notices.
 */
export function StudioHome() {
  return (
    <StudioGate load={getStudioHome} loading="Dashboard를 불러오는 중입니다…">
      {(data, _, reload) => <Dashboard data={data} reload={reload} />}
    </StudioGate>
  );
}

function Dashboard({ data, reload }: { data: StudioHomeData; reload: () => Promise<void> }) {
  const { season, seasons, events, programs, runs, projects } = data;
  const today = useToday();
  // What is on it depends on the day: read again when the page is open past midnight.
  const day = useRef(today);
  useEffect(() => {
    if (day.current === today) return;
    day.current = today;
    void reload();
  }, [today, reload]);

  // Each program in the season its page opens on, that of its next session or else its last:
  // Momentum runs in the breaks, so that is not always today's season.
  const cards = [
    ...programs.map((slug) => {
      const run = runs[slug] ?? { season: null, sessions: 0, next: null };
      return {
        key: slug,
        label: dashboardLabel(slug, programs),
        value: run.sessions,
        unit: "회",
        href: programHref(slug, run.season ?? undefined),
        card: PROGRAMS[slug].tone.card,
        text: PROGRAMS[slug].tone.text,
        note: !run.season
          ? "예정된 일정 없음"
          : run.next
            ? `${run.season} · 다음 ${formatDay(run.next)}`
            : `${run.season} 일정 종료`,
      };
    }),
    {
      key: "projects",
      label: "Projects",
      value: projects,
      unit: "개",
      href: `/projects${hashForFilter(season)}`,
      card: "border-line bg-linear-to-bl from-surface-soft to-surface to-70%",
      text: "text-ink",
      note: `${season} 프로젝트 보기`,
    },
  ];

  return (
    <div className="grid gap-12 max-sm:gap-9">
      {/* Read again with the calendar, whose entries of the coming week are on it. */}
      <TodoList
        key={JSON.stringify(data.todos)}
        initial={data.todos}
        events={events}
        programs={programs}
        today={today}
      />
      <StudioTimeline
        events={events}
        seasons={seasons}
        programs={programs}
        today={today}
        onEdited={reload}
      />

      <section className="grid gap-4" aria-labelledby="studio-shortcuts">
        {/* No season in the title: each card is in a season of its own and names it. */}
        <h2 id="studio-shortcuts" className="text-heading text-ink">
          바로가기
        </h2>
        {/* The member's programs and Projects in one row; two a row below that, the last across if odd. */}
        <ul
          className={clsx(
            "grid gap-3 max-lg:grid-cols-2",
            cards.length === 5 ? "grid-cols-5" : "grid-cols-4",
          )}
        >
          {cards.map((card) => (
            <li key={card.key} className="max-lg:last:odd:col-span-2">
              <Link
                href={card.href}
                className={clsx(
                  "group grid gap-3 rounded-card border p-5 transition-[border-color,box-shadow] hover:shadow-raised max-sm:p-4",
                  card.card,
                )}
              >
                <span
                  className={clsx(
                    // One line in the row of five ("Senior Momentum"), a size down there.
                    "flex items-center gap-2 text-[1.0625rem] font-bold whitespace-nowrap max-lg:text-subheading max-sm:text-[1rem] max-sm:whitespace-normal",
                    card.text,
                  )}
                >
                  {card.label}
                  <ArrowRightIcon className="ml-auto size-4 opacity-60 transition-transform group-hover:translate-x-0.5" />
                </span>
                <span className="flex items-baseline gap-1">
                  <span className="text-[2rem] leading-none font-bold text-ink tabular-nums">
                    {card.value}
                  </span>
                  <span className="text-small font-semibold text-muted">{card.unit}</span>
                </span>
                <span className="text-label text-muted">{card.note}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
