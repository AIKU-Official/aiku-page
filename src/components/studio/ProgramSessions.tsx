"use client";

import clsx from "clsx";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

import { getProgramSessions } from "@/actions/studio";
import { EmptyNotice } from "@/components/ui/EmptyNotice";
import { GroupHeading } from "@/components/ui/GroupHeading";
import { ChevronLeftIcon, ChevronRightIcon } from "@/components/ui/icons";
import { newestFirst, parseSeasonName, seasonName } from "@/lib/seasons/name";
import type { ProgramSession } from "@/lib/studio/load-sessions";
import { PROGRAMS, programHref, sessionHref, type ProgramSlug } from "@/lib/studio/programs";
import { sessionAnchor, todayInKorea } from "@/lib/studio/timeline";

import { SessionFace, seasonTracks, type SeasonTracks } from "./SessionFace";
import { StudioGate } from "./StudioGate";

/**
 * Session cards a row: a Momentum session is wide, one column per track; a
 * Seminar session lists several talks, so two a row keep it from growing
 * long; a DeepIntoDeep lecture is short, so three.
 */
const SESSION_COLUMNS: Record<ProgramSlug, string> = {
  deepintodeep: "grid-cols-3 max-lg:grid-cols-2 max-sm:grid-cols-1",
  momentum: "grid-cols-1",
  seminar: "grid-cols-2 max-sm:grid-cols-1",
};

/**
 * One program, one season at a time (?season=26-2, kept in the address so a
 * link can open a season), moved between with arrows beside the season's
 * name; its sessions newest first.
 */
export function ProgramSessions({ slug }: { slug: ProgramSlug }) {
  return (
    <StudioGate
      load={(token) => getProgramSessions(token, slug)}
      loading="일정을 불러오는 중입니다…"
    >
      {(sessions) => <ProgramList slug={slug} sessions={sessions} />}
    </StudioGate>
  );
}

function ProgramList({ slug, sessions }: { slug: ProgramSlug; sessions: ProgramSession[] }) {
  const router = useRouter();
  const params = useSearchParams();
  // The program's seasons, newest first by the seasons table's own order.
  const seasons = [...new Map(sessions.map((s) => [s.season, s.seasonOrder]))]
    .sort((a, b) => a[1] - b[1])
    .map(([name]) => name);
  // ?season= takes any accepted alias (2026-S, 26-S …) and resolves it to the stored name.
  const wanted = params.get("season");
  const parsed = wanted ? parseSeasonName(wanted) : null;
  const wantedName = parsed ? seasonName(parsed.year, parsed.term) : null;
  // One season at a time: the one asked for (even with nothing in it yet, so
  // the address and the heading agree), else the program's newest.
  if (wantedName && !seasons.includes(wantedName) && parsed) {
    seasons.push(wantedName);
    seasons.sort((a, b) => {
      const x = parseSeasonName(a)!;
      const y = parseSeasonName(b)!;
      return newestFirst(x, y);
    });
  }
  const season = wantedName && parsed ? wantedName : seasons[0];
  const at = seasons.indexOf(season);
  const older = seasons[at + 1];
  const newer = seasons[at - 1];
  const now = todayInKorea();
  // Opened from the calendar at one session (#session-<date>): bring it into
  // view and mark it for a moment. Runs once the sessions are on the page.
  const [marked, setMarked] = useState<string | null>(null);
  useEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    const row = id ? document.getElementById(id) : null;
    if (!row) return;
    row.scrollIntoView({ block: "center" });
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the hash is only known in the browser
    setMarked(id);
    const timer = window.setTimeout(() => setMarked(null), 4000);
    return () => window.clearTimeout(timer);
  }, []);

  const choose = (name: string) => router.replace(programHref(slug, name), { scroll: false });

  if (!season) {
    return <EmptyNotice>아직 등록된 일정이 없습니다.</EmptyNotice>;
  }

  return (
    <div className="grid gap-8">
      {[season].map((season) => {
        const rows = sessions.filter((session) => session.season === season);
        // Momentum's tracks in one order for the whole season, so CV, NLP and RL
        // keep their columns from session to session.
        const tracks = seasonTracks(rows);
        return (
          <section key={season} className="grid gap-3" aria-label={season}>
            {/* The season's name between arrows in the program's colour (the page's
                accent scope): left for the season before, right for the one after. */}
            <GroupHeading
              title={season}
              count={`${rows.length}회`}
              marker={
                <SeasonArrow
                  label={older ? `이전 시즌 ${older}` : "이전 시즌 없음"}
                  disabled={!older}
                  onClick={() => older && choose(older)}
                  icon={<ChevronLeftIcon className="size-6" />}
                />
              }
              after={
                <SeasonArrow
                  label={newer ? `다음 시즌 ${newer}` : "다음 시즌 없음"}
                  disabled={!newer}
                  onClick={() => newer && choose(newer)}
                  icon={<ChevronRightIcon className="size-6" />}
                />
              }
            />
            {rows.length === 0 ? (
              <EmptyNotice>이 시즌에는 아직 일정이 없습니다.</EmptyNotice>
            ) : null}
            {/* Cards as in a gallery, one a row on phones. */}
            <ol className={clsx("grid gap-4", SESSION_COLUMNS[slug])}>
              {rows.map((session) => (
                <SessionCard
                  key={session.id}
                  slug={slug}
                  session={session}
                  tracks={tracks}
                  now={now}
                  marked={marked === sessionAnchor(session.date)}
                />
              ))}
            </ol>
          </section>
        );
      })}
    </div>
  );
}

/**
 * One session as a card. Where the program's sessions have their own page
 * (PROGRAMS.sessionPage: Seminar), the card opens it, on every screen; the
 * others' cards open nothing for now.
 */
function SessionCard({
  slug,
  session,
  tracks,
  now,
  marked,
}: {
  slug: ProgramSlug;
  session: ProgramSession;
  tracks: SeasonTracks;
  now: string;
  marked: boolean;
}) {
  const router = useRouter();
  const opens = PROGRAMS[slug].sessionPage;
  return (
    <li
      id={sessionAnchor(session.date)}
      className={clsx(
        // One column at the card's own width, so a long title or keyword wraps or is cut short
        // rather than pushing the date and the download buttons out of the card.
        "relative grid grid-cols-1 content-start gap-4 rounded-card border bg-surface p-5 transition-[translate,box-shadow,background-color,border-color] duration-200 max-sm:p-4",
        opens &&
          "hover:-translate-y-1 hover:shadow-[0_14px_36px_rgb(29_29_29/0.09)] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-green-500",
        marked
          ? "border-green-400 bg-green-50 duration-700"
          : clsx("border-line", opens && "hover:border-line-strong"),
      )}
    >
      <SessionFace
        slug={slug}
        session={session}
        tracks={tracks}
        now={now}
        onOpen={opens ? () => router.push(sessionHref(slug, session.id)) : undefined}
      />
    </li>
  );
}

/** An arrow beside the season's name, in the page's accent colour. */
function SeasonArrow({
  label,
  disabled,
  onClick,
  icon,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  icon: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="inline-flex size-10 items-center justify-center rounded-full text-green-700 transition-colors hover:bg-green-100 disabled:pointer-events-none disabled:text-line-strong"
    >
      {icon}
    </button>
  );
}
