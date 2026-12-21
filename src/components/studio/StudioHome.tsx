"use client";

import clsx from "clsx";
import Link from "next/link";

import {
  getStudioHome,
  type StudioEvent,
  type StudioHome as StudioHomeData,
} from "@/actions/studio";
import { ArrowRightIcon } from "@/components/ui/icons";
import { formatDay } from "@/lib/activity/calendar";
import { hashForFilter } from "@/lib/projects/filter";
import { programHref, PROGRAMS } from "@/lib/studio/programs";
import { todayInKorea } from "@/lib/studio/timeline";

import { StudioGate } from "./StudioGate";
import { StudioTimeline } from "./StudioTimeline";

/**
 * The first page of AIKU Studio: what is coming up and the current season's
 * programs. Only 주니어, 시니어
 * and 활동 OB get past the notices.
 */
export function StudioHome() {
  return (
    <StudioGate load={getStudioHome} loading="Dashboard를 불러오는 중입니다…">
      {(data) => <Dashboard data={data} />}
    </StudioGate>
  );
}

function Dashboard({ data }: { data: StudioHomeData }) {
  const { season, events, programs, counts } = data;
  const today = todayInKorea();
  // The next session of a program in the current season, for "다음" on its card.
  const next = (kind: StudioEvent["kind"]) =>
    events.find((event) => event.kind === kind && event.current && event.date >= today);

  const cards = [
    ...programs.map((slug) => {
      const upcoming = next(PROGRAMS[slug].kind);
      const value = counts[slug] ?? 0;
      return {
        key: slug,
        label: PROGRAMS[slug].label,
        value,
        unit: "회",
        // The program's newest season with sessions (its page's own choice), not
        // today's: Momentum runs in the breaks, so a term season has none.
        href: programHref(slug),
        card: PROGRAMS[slug].tone.card,
        text: PROGRAMS[slug].tone.text,
        note: upcoming
          ? `다음 · ${formatDay(upcoming.date)}`
          : value
            ? "이번 시즌 일정 끝"
            : "이번 시즌 일정 없음",
      };
    }),
    {
      key: "projects",
      label: "Projects",
      value: counts.projects,
      unit: "개",
      href: `/projects${hashForFilter(season)}`,
      card: "border-line bg-linear-to-bl from-surface-soft to-surface to-70%",
      text: "text-ink",
      note: `${season} 프로젝트 보기`,
    },
  ];

  return (
    <div className="grid gap-12 max-sm:gap-9">
      <StudioTimeline events={events} programs={programs} today={today} />

      <section className="grid gap-4" aria-labelledby="studio-season">
        <h2 id="studio-season" className="text-heading text-ink">
          {season}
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
